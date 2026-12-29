const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const FileUtils = require('../utils/fileUtils');
const TicketService = require('../services/ticketService');
const FolderPolicy = require('../services/folderPolicy');
const ExtractionService = require('../services/extractionService');
const DownloadManager = require('../services/downloadManager');

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-test-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

test('folders are listed first, in natural order, with size and date', async () => {
  for (const name of ['part10.bin', 'part2.bin']) fs.writeFileSync(path.join(dir, name), 'four');
  fs.mkdirSync(path.join(dir, 'zeta'));
  fs.symlinkSync('/nowhere', path.join(dir, 'broken'));
  const { items } = await FileUtils.listDirectory(dir);
  assert.deepEqual(items.map((i) => i.name), ['zeta', 'broken', 'part2.bin', 'part10.bin']);
  assert.equal(items[0].size, null);
  assert.equal(items[2].size, 4);
  assert.ok(Math.abs(Date.now() - items[2].modifiedAt) < 60000);
});

test('listing outside the download folder is refused', async () => {
  await assert.rejects(FileUtils.listDirectory(dir, '../..'), /outside/);
});

for (const [ext, flag] of [['tar', ''], ['tar.gz', 'z'], ['tar.bz2', 'j']]) {
  test(`${ext} archives extract without blocking other work`, async () => {
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src', 'a.bin'), Buffer.alloc(20e6));
    execFileSync('tar', [`-c${flag}f`, path.join(dir, `x.${ext}`), '-C', path.join(dir, 'src'), 'a.bin']);
    let ticks = 0;
    const timer = setInterval(() => { ticks++; }, 1);
    const result = await FileUtils.extractArchive(dir, `x.${ext}`, () => {});
    clearInterval(timer);
    assert.equal(result.fileCount, 1);
    assert.equal(fs.statSync(path.join(dir, 'x', 'a.bin')).size, 20e6);
    assert.ok(ticks > 0, 'timers must keep running during extraction');
  });
}

test('a damaged archive reports an error and leaves no folder behind', async () => {
  fs.writeFileSync(path.join(dir, 'bad.tar.gz'), 'not an archive');
  await assert.rejects(FileUtils.extractArchive(dir, 'bad.tar.gz', () => {}));
  assert.ok(!fs.existsSync(path.join(dir, 'bad')));
});

test('an event ticket works once and expires', () => {
  const tickets = new TicketService();
  const ticket = tickets.issue();
  assert.equal(tickets.redeem(ticket), true);
  assert.equal(tickets.redeem(ticket), false);
  assert.equal(tickets.redeem(undefined), false);
  const expired = new TicketService(-1);
  assert.equal(expired.redeem(expired.issue()), false);
});

test('the main download folder cannot be deleted, renamed or moved', () => {
  fs.writeFileSync(path.join(dir, 'keep.txt'), 'x');
  fs.mkdirSync(path.join(dir, 'sub'));
  for (const root of ['.', './', 'sub/..']) {
    assert.throws(() => FileUtils.deleteItem(dir, root), /main download folder/);
    assert.throws(() => FileUtils.renameItem(dir, root, 'other'), /main download folder/);
    assert.throws(() => FileUtils.moveItem(dir, root, 'sub'), /main download folder/);
  }
  assert.ok(fs.existsSync(path.join(dir, 'keep.txt')));
});

test('a folder cannot be moved into itself', () => {
  fs.mkdirSync(path.join(dir, 'a', 'b'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'ab'));
  assert.throws(() => FileUtils.moveItem(dir, 'a', 'a'), /into itself/);
  assert.throws(() => FileUtils.moveItem(dir, 'a', 'a/b'), /into itself/);
  assert.equal(FileUtils.moveItem(dir, 'a', 'ab'), path.join('ab', 'a')); // similar name is fine
});

test('deleting a link to a folder leaves the folder alone', () => {
  fs.mkdirSync(path.join(dir, 'real'));
  fs.writeFileSync(path.join(dir, 'real', 'keep.txt'), 'x');
  fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'link'));
  FileUtils.deleteItem(dir, 'link');
  assert.ok(!fs.existsSync(path.join(dir, 'link')));
  assert.ok(fs.existsSync(path.join(dir, 'real', 'keep.txt')));
});

test('files and folders used by a running download are recognised', () => {
  const manager = new DownloadManager(dir, {}, {}, {}, {});
  const add = (id, d) => manager.downloads.set(id, d);
  add('1', { downloadPath: path.join(dir, 'films/new'), outputPath: path.join(dir, 'films/new/a.mkv') });
  add('2', { status: 'queued', folder: 'music' }); // not started: nothing on disk yet
  add('3', { cancelled: true, downloadPath: path.join(dir, 'old') });
  for (const used of ['films', 'films/new', 'films/new/a.mkv', 'films/new/a.mkv.aria2']) {
    assert.equal(manager.isPathInUse(used), true, used);
  }
  for (const free of ['film', 'films/new/b.mkv', 'films/other', 'music', 'old']) {
    assert.equal(manager.isPathInUse(free), false, free);
  }
});

test('extractions are listed while running and after they end, then forgotten', async () => {
  const events = [];
  const service = new ExtractionService(dir, { broadcast: (e) => events.push(e) }, { sse() {}, sseError() {} }, 200);
  const ended = async () => {
    while (service.list().some((e) => e.status === 'extracting')) await new Promise((r) => setTimeout(r, 10));
  };
  fs.mkdirSync(path.join(dir, 'in'));
  fs.writeFileSync(path.join(dir, 'in', 'a.txt'), 'a');
  execFileSync('tar', ['-czf', path.join(dir, 'in', 'good.tar.gz'), '-C', path.join(dir, 'in'), 'a.txt']);
  fs.writeFileSync(path.join(dir, 'bad.zip'), 'broken');

  assert.throws(() => service.start('in/a.txt'), /not a supported/);
  service.start('in/good.tar.gz');
  assert.equal(service.list()[0].status, 'extracting');
  service.start('bad.zip');
  await ended();

  const [good, bad] = service.list();
  assert.equal(good.status, 'complete');
  assert.equal(good.outputPath, path.join('in', 'good'));
  assert.equal(good.fileCount, 1);
  assert.equal(bad.status, 'failed');
  assert.ok(bad.error);
  assert.ok(events.some((e) => e.type === 'extraction_failed' && e.extraction.id === bad.id));
  assert.throws(() => service.start('in/good.tar.gz'), /already exists/);
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(service.list(), []);
});

test('folders of other apps are protected', () => {
  for (const d of ['photos/library', 'movies/new', 'nested/photos', 'photos-old']) {
    fs.mkdirSync(path.join(dir, d), { recursive: true });
  }
  fs.symlinkSync(path.join(dir, 'photos'), path.join(dir, 'link'));
  const policy = new FolderPolicy(dir, { keep: ['movies'], readOnly: ['photos', 'nested/photos'] });

  for (const p of ['photos', 'photos/', './photos', 'movies/../photos', 'photos/library', 'photos/library/a.jpg',
    'movies', 'nested', 'nested/photos', 'link/library']) {
    assert.equal(policy.canChange(p), false, p);
  }
  for (const p of ['movies/new', 'movies/a.mkv', 'photos-old', 'other.zip', 'link']) {
    assert.equal(policy.canChange(p), true, p);
  }
  for (const p of ['photos', 'photos/library', 'photos/not/there/yet', 'link/library']) {
    assert.equal(policy.canAddTo(p), false, p);
  }
  for (const p of ['', undefined, 'movies', 'movies/new', 'photos-old']) {
    assert.equal(policy.canAddTo(p), true, String(p));
  }
});
