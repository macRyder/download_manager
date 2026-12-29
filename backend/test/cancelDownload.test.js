// Runs the real aria2c against a slow local server, in temporary folders only.
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const DownloadManager = require('../services/downloadManager');
const DatabaseService = require('../services/database');

const ORIGINAL = 'the file the user already had';
let server, base, dir, db, manager, events, removedJobs;

before(async () => {
  server = http.createServer((req, res) => {
    const headers = { 'Content-Length': 50e6 };
    if (req.url.startsWith('/named/')) {
      headers['Content-Disposition'] = 'attachment; filename="served.bin"';
    }
    if (req.url.startsWith('/small/')) {
      res.writeHead(200, { 'Content-Length': 4 });
      res.end('done');
      return;
    }
    const start = () => {
      if (res.destroyed) return; // client left first; a timer would never stop
      res.writeHead(200, headers);
      const timer = setInterval(() => res.write(Buffer.alloc(100000)), 50);
      res.on('close', () => clearInterval(timer));
    };
    setTimeout(start, req.url.startsWith('/late/') ? 5000 : 0);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-test-'));
  events = [];
  removedJobs = [];
  const record = (type) => (id, ...rest) => events.push({ type, id, rest });
  const sse = {
    broadcast: (e) => events.push(e),
    broadcastDownloadStarted: (d) => events.push({ type: 'started', id: d.id }),
    broadcastDownloadProgress: (d) => events.push({ type: 'progress', id: d.id }),
    broadcastDownloadComplete: (d) => events.push({ type: 'complete', id: d.id }),
    broadcastDownloadCancelled: record('cancelled'),
  };
  const logger = { download() {}, downloadError() {}, error() {} };
  db = new DatabaseService(':memory:');
  manager = new DownloadManager(dir, sse, { DEFAULT_CONNECTIONS: 1 }, db, logger);
  manager.setQueueService({
    addDownload: async () => 'job-1',
    removeJob: async (id) => { removedJobs.push(id); return true; },
  });
});

afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const jobFor = (url, id = 'd1') => ({
  data: { downloadId: id, url: base + url, folder: '', connections: 1, name: '' },
  attemptsMade: 0,
  opts: { attempts: 3 },
});

async function waitFor(check, what) {
  const deadline = Date.now() + 8000;
  while (!check()) {
    if (Date.now() > deadline) assert.fail(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

const files = () => fs.readdirSync(dir).sort();
const writeOriginal = () => fs.writeFileSync(path.join(dir, 'file.bin'), ORIGINAL);
const assertOriginal = () =>
  assert.equal(fs.readFileSync(path.join(dir, 'file.bin'), 'utf8'), ORIGINAL);

test('cancelling a running download keeps an existing file with the same name', async () => {
  writeOriginal();
  const done = manager.processDownload(jobFor('/slow/file.bin'));
  await waitFor(() => files().includes('file.1.bin'), 'aria2c to start writing');
  manager.cancelDownload('d1');
  await done;
  assert.deepEqual(files(), ['file.bin']);
  assertOriginal();
});

test('cancelling removes a partial file whose name came from the server', async () => {
  writeOriginal();
  const done = manager.processDownload(jobFor('/named/file.bin'));
  await waitFor(() => files().includes('served.bin'), 'aria2c to start writing');
  manager.cancelDownload('d1');
  await done;
  assert.deepEqual(files(), ['file.bin']);
  assertOriginal();
});

test('cancelling before the server answers deletes nothing', async () => {
  writeOriginal();
  const done = manager.processDownload(jobFor('/late/file.bin'));
  await new Promise((r) => setTimeout(r, 1500));
  manager.cancelDownload('d1');
  await done;
  assert.deepEqual(files(), ['file.bin']);
  assertOriginal();
});

test('cancelling a queued download keeps existing files and never starts it', async () => {
  writeOriginal();
  const { downloadId } = manager.createDownload('https://example.com/file.bin', '', 1);
  await new Promise(setImmediate);
  manager.cancelDownload(downloadId);
  assertOriginal();
  assert.deepEqual(removedJobs, ['job-1']);

  // Even if the worker had already picked the job up
  await manager.processDownload(jobFor('/slow/file.bin', downloadId));
  assert.ok(!events.some((e) => e.type === 'started'));
  assert.deepEqual(files(), ['file.bin']);
});

test('cancelling right after adding still removes the queued job', async () => {
  const { downloadId } = manager.createDownload('https://example.com/file.bin', '', 1);
  manager.cancelDownload(downloadId);
  await new Promise(setImmediate);
  assert.deepEqual(removedJobs, ['job-1']);
});

test('no progress is reported after a cancel', async () => {
  const done = manager.processDownload(jobFor('/slow/file.bin'));
  await waitFor(() => events.some((e) => e.type === 'progress'), 'progress');
  manager.cancelDownload('d1');
  await done;
  const cancelledAt = events.findIndex((e) => e.type === 'cancelled');
  assert.ok(cancelledAt >= 0);
  assert.deepEqual(events.slice(cancelledAt + 1), []);
});

test('a finished download cannot be cancelled and its file is kept', async () => {
  await manager.processDownload(jobFor('/small/file.bin'));
  assert.throws(() => manager.cancelDownload('d1'), /already completed/);
  assert.equal(fs.readFileSync(path.join(dir, 'file.bin'), 'utf8'), 'done');
});

test('cancelling does not delete a file another download of the same URL finished', async () => {
  const file = path.join(dir, 'file.bin');
  fs.writeFileSync(file, 'finished by the first download');
  const first = { id: 'a', url: base, status: 'completed', outputPath: file };
  const second = { id: 'b', url: base, status: 'downloading', outputPath: file };
  manager.downloads.set('a', first).set('b', second);
  manager._releaseSharedFile(first);
  manager._finish(first);
  manager.cancelDownload('b');
  assert.ok(fs.existsSync(file));
});

test('a path split across output chunks is still recognised', () => {
  const info = { downloadPath: '/media' };
  const tracker = manager._createPathTracker(info);
  tracker.push('FILE: /media/my fi');
  assert.equal(info.outputPath, undefined);
  tracker.push('le.bin\n');
  assert.equal(info.outputPath, '/media/my file.bin');
  tracker.push('FILE: /elsewhere/x.bin\n');
  assert.equal(info.outputPath, '/media/my file.bin');
});
