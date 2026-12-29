const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const FileUtils = require('../utils/fileUtils');
const TicketService = require('../services/ticketService');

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
