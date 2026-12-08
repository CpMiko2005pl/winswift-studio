'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

test('only Linux amd64 updates are offered and only matching bytes are saved', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'winswift-update-'));
  const bytes = 'package fixture';
  const m = { channel: 'windows', version: '1.0.1',
    url: 'https://example.test/linux/amd64/winswift-studio-linux_1.0.1_amd64.deb',
    sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  let body = bytes;
  const module = { exports: {} };
  vm.runInNewContext(await fs.readFile(path.join(__dirname, '../updater.js'), 'utf8'), {
    module, process, URL, AbortSignal, AbortController,
    require: n => n === 'electron' ? { app: { isPackaged: true, getVersion: () => '1.0.0' } } : require(n),
    fetch: async url => {
      if (url === m.url) return new Response(body);
      assert.equal(url, 'https://winswift.tacticalops.fun/linux/amd64/update.json');
      return Response.json(m);
    }
  });
  const updater = module.exports;
  try {
    assert.ok((await updater.check()).error);
    m.channel = 'linux-amd64';
    assert.equal((await updater.check()).available, true);
    body = 'damaged';
    assert.equal((await updater.download(temp, () => {})).error, 'checksum');
    assert.deepEqual(await fs.readdir(path.join(temp, 'updates')), []);
    body = bytes;
    const { file } = await updater.download(temp, () => {});
    assert.equal(await fs.readFile(file, 'utf8'), bytes);
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
