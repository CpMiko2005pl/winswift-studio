'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

async function run() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'winswift-license-'));
  const key = 'WS1' + crypto.randomBytes(32).toString('hex').toUpperCase();
  const shop = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.end(JSON.stringify({ valid: JSON.parse(body).license_key === key, type: 'license' }));
  });
  shop.listen(0, '127.0.0.1');
  await once(shop, 'listening');
  const reserve = http.createServer().listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const broker = spawn(process.execPath, [path.join(__dirname, '../website/server/api/server.js')], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: path.join(temp, 'server'),
      SHOP_API: 'http://127.0.0.1:' + shop.address().port }, stdio: ['ignore', 'pipe', 'inherit']
  });
  try {
    await Promise.race([once(broker.stdout, 'data'), once(broker, 'exit').then(() => { throw Error('broker exited'); })]);
    const api = 'http://127.0.0.1:' + port + '/api';
    const { spki } = await (await fetch(api + '/pubkey')).json();
    function client() {
      const mock = { app: { isPackaged: false, getVersion: () => '1.0.0', getPath: () => temp },
        safeStorage: { isEncryptionAvailable: () => false } };
      const module = { exports: {} };
      vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../activation.js'), 'utf8'), {
        module, require: n => n === 'electron' ? mock : require(n), Buffer, fetch, AbortSignal,
        setInterval() {}, process: { env: { SWIFTCODE_LICENSE_TEST: '1', SWIFTCODE_LICENSE_API: api, SWIFTCODE_LICENSE_PUBKEY: spki } }
      });
      module.exports.init({});
      return module.exports;
    }
    const a = client();
    assert.equal(a.isLocked(), true);
    assert.equal((await a.activate(key)).ok, true);
    const b = client();
    assert.equal(b.state().status, 'licensed');
    assert.equal((await b.checkOnline()).status, 'licensed');
    assert.equal((await b.deactivate()).ok, true);
    assert.equal(client().isLocked(), true);
    console.log('PASS existing broker activation, signed offline reload, check and deactivation');
  } finally {
    broker.kill();
    shop.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
