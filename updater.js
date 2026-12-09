const { pipeline } = require('stream/promises');
const { Readable } = require('stream');
const { app } = require('electron');

// Each platform has its own channel: Ubuntu gets a .deb, a Mac a .dmg for its processor (Apple silicon or Intel).
const IS_MAC = process.platform === 'darwin';
const MAC_ARCH = process.arch === 'arm64' ? 'arm64' : 'x64';
const CHANNEL = IS_MAC ? 'mac-' + MAC_ARCH : 'linux-amd64';
const feed = (!app.isPackaged && (process.env.WINSWIFT_UPDATE_URL || process.env.WINSWIFT_LINUX_UPDATE_URL)) ||
  (IS_MAC ? `https://winswift.tacticalops.fun/mac/${MAC_ARCH}/update.json` : 'https://winswift.tacticalops.fun/linux/amd64/update.json');
const packageName = version => IS_MAC ? `/WinSwift-Studio-${version}-mac-${MAC_ARCH}.dmg` : `/winswift-studio-linux_${version}_amd64.deb`;

let available = null;

async function check() {
  available = null;
  const current = app.getVersion();
  try {
    const res = await fetch(feed, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { current, error: 'HTTP ' + res.status };
    const m = await res.json();
    const version = /^\d+\.\d+\.\d+$/.test(m.version) && m.version;
    const url = new URL(m.url);
    if (!version || m.channel !== CHANNEL || url.protocol !== 'https:' ||
        !url.pathname.endsWith(packageName(version)) ||
        !/^[a-f0-9]{64}$/.test(m.sha256)) return { current, error: 'Invalid release manifest' };
    const differences = version.split('.').map((n, i) => Number(n) - Number(current.split('.')[i]));
    available = differences.find(n => n !== 0) > 0 ? { latest: version, url: url.href, sha256: m.sha256 } : null;
    return { current, latest: version, available: differences.find(n => n !== 0) > 0,
      notes: m.notes || '', notesEn: m.notes_en || '', url: url.href, sha256: m.sha256, canInstall: false,
      // "label": "unstable" marks a test version (the update sheet shows a badge); updates are never forced
      channel: /^[a-z]{1,16}$/i.test(m.label || '') ? m.label.toLowerCase() : '', mandatory: false };
  } catch { return { current, offline: true }; }
}

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let downloading = null;

async function fetchTo(url, file, info, onProgress, ctrl) {
  const res = await fetch(url, { headers: headers(), signal: ctrl.signal });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const total = +res.headers.get('content-length') || info.size || 0;
  const tmp = file + '.part';
  const hash = crypto.createHash('sha256');
  let received = 0, lastSent = 0;
  try {
    await pipeline(Readable.fromWeb(res.body), async function* (source) {
      for await (const chunk of source) {
        received += chunk.length;
        hash.update(chunk);
        if (Date.now() - lastSent > 150) { lastSent = Date.now(); onProgress({ received, total }); }
        yield chunk;
      }
    }, fs.createWriteStream(tmp, { mode: 0o600 }), { signal: ctrl.signal });
    if (hash.digest('hex') !== info.sha256) throw Error('checksum');
    await fs.promises.rename(tmp, file);
    onProgress({ received, total });
  } finally { await fs.promises.rm(tmp, { force: true }); }
}

async function download(cache, onProgress) {
  const info = available;
  if (!info || downloading) return { error: 'unavailable' };
  const ctrl = downloading = new AbortController();
  try {
    const dir = path.join(cache, 'updates');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, path.basename(new URL(info.url).pathname));
    await fetchTo(info.url, file, info, onProgress, ctrl);
    return { file };
  } catch (error) {
    return { error: ctrl.signal.aborted ? 'cancelled' : error.message };
  } finally { downloading = null; }
}

const headers = () => ({ 'User-Agent': (IS_MAC ? 'WinSwift-Studio-Mac/' : 'WinSwift-Studio-Linux/') + app.getVersion() });
module.exports = { check, download, cancel: () => downloading?.abort() };
