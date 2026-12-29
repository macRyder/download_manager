const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const DatabaseService = require('../services/database');
const DownloadManager = require('../services/downloadManager');

let dir, db, events, queued, pending;
const logger = { download() {}, downloadError() {}, error() {} };

function newManager() {
  const push = (type) => (d) => events.push({ type, ...d });
  const manager = new DownloadManager(dir, {
    broadcast: (e) => events.push(e),
    broadcastDownloadStarted: push('download_started'),
    broadcastDownloadProgress: push('download_progress'),
    broadcastDownloadComplete: push('download_complete'),
    broadcastDownloadCancelled: (id) => events.push({ type: 'download_cancelled', id }),
  }, { DEFAULT_CONNECTIONS: 4 }, db, logger);
  manager.setQueueService({
    addDownload: async (data) => { queued.push(data); return `job-${queued.length}`; },
    removeJob: async () => true,
    getPendingJobs: async () => pending,
  });
  return manager;
}

const failedJob = (id, attemptsMade) => ({
  data: { downloadId: id }, attemptsMade, opts: { attempts: 3 },
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-test-'));
  db = new DatabaseService(':memory:');
  events = [];
  queued = [];
  pending = [];
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a failed download can be retried after a restart, with its settings', async () => {
  const before = newManager();
  const { downloadId } = before.createDownload('https://example.com/a.zip', 'films', 7, 'My film');
  before.onDownloadFailed(failedJob(downloadId, 3), new Error('no network'));

  const after = newManager();
  await after.retryDownload(downloadId);
  assert.deepEqual(queued[1], {
    downloadId, url: 'https://example.com/a.zip', folder: 'films', connections: 7, name: 'My film',
  });
  const [item, ...rest] = after.getDownloads();
  assert.equal(rest.length, 0);
  assert.equal(item.status, 'queued');
  assert.equal(item.error, null);
});

test('only failed downloads can be retried', async () => {
  const manager = newManager();
  const { downloadId } = manager.createDownload('https://example.com/a.zip', '', 1);
  await assert.rejects(manager.retryDownload(downloadId), /Only failed/);
  await assert.rejects(manager.retryDownload('missing'), /not found/);
});

test('cleared history stays cleared, and active downloads stay', () => {
  const manager = newManager();
  const failed = manager.createDownload('https://example.com/a.zip', '', 1).downloadId;
  const active = manager.createDownload('https://example.com/b.zip', '', 1).downloadId;
  manager.onDownloadFailed(failedJob(failed, 3), new Error('x'));
  assert.equal(manager.getDownloads().length, 2);
  manager.clearHistory();
  assert.deepEqual(manager.getDownloads().map((d) => d.id), [active]);
});

test('an active download cannot be removed from the list', () => {
  const manager = newManager();
  const { downloadId } = manager.createDownload('https://example.com/a.zip', '', 1);
  assert.throws(() => manager.removeFromHistory(downloadId), /still active/);
  manager.cancelDownload(downloadId);
  manager.removeFromHistory(downloadId);
  assert.deepEqual(manager.getDownloads(), []);
});

test('waiting to retry is reported with the reason, and can be cancelled', () => {
  const manager = newManager();
  const { downloadId } = manager.createDownload('https://example.com/a.zip', '', 1);
  manager.onDownloadRetrying(failedJob(downloadId, 1), new Error('Network problem'));
  const [item] = manager.getDownloads();
  assert.equal(item.status, 'retrying');
  assert.equal(item.error, 'Network problem');
  assert.equal(item.attempt, 2);
  assert.equal(events.at(-1).type, 'download_retrying');
  manager.cancelDownload(downloadId);
  assert.equal(manager.getDownloads()[0].status, 'cancelled');
});

test('downloads still in the queue are listed and cancellable after a restart', async () => {
  pending = [{
    id: 'job-9', timestamp: 1000,
    data: { downloadId: 'q1', url: 'https://example.com/a.zip', folder: '', connections: 2, name: '' },
  }];
  const manager = newManager();
  await manager.restoreQueued();
  assert.equal(manager.getDownloads()[0].status, 'queued');
  manager.cancelDownload('q1');
  // The worker may still be handed the job: it must not start
  await manager.processDownload({ ...pending[0], attemptsMade: 0, opts: { attempts: 3 } });
  assert.ok(!events.some((e) => e.type === 'download_started'));
});

test('newest downloads come first', () => {
  const manager = newManager();
  db.saveDownload({ id: 'old', url: 'u', status: 'completed', startTime: 1 });
  db.saveDownload({ id: 'mid', url: 'u', status: 'completed', startTime: 2 });
  const { downloadId } = manager.createDownload('https://example.com/a.zip', '', 1);
  assert.deepEqual(manager.getDownloads().map((d) => d.id), [downloadId, 'mid', 'old']);
});

test('a database from an older version is upgraded and keeps its rows', () => {
  const file = path.join(dir, 'old.db');
  const old = new Database(file);
  old.exec(`CREATE TABLE downloads (id TEXT PRIMARY KEY, url TEXT NOT NULL, name TEXT,
    filename TEXT, folder TEXT, status TEXT NOT NULL, total TEXT, downloaded TEXT,
    method TEXT DEFAULT 'aria2c', error TEXT, started_at INTEGER, finished_at INTEGER);
    INSERT INTO downloads (id, url, status) VALUES ('x', 'u', 'completed')`);
  old.close();
  for (let i = 0; i < 2; i++) { // opening twice must also work
    const upgraded = new DatabaseService(file);
    assert.equal(upgraded.getDownloadById('x').status, 'completed');
    upgraded.saveDownload({ id: 'y', url: 'u', status: 'failed', connections: 3 });
    assert.equal(upgraded.getDownloadById('y').connections, 3);
    upgraded.close();
  }
});
