// First-run setup: installs what building Swift needs, with a % for every part.
// On a Mac that is one part:
//   clt        Apple's Command Line Tools (swiftc, SourceKit-LSP, LLDB, git, the macOS SDK): xcode-select --install opens
//              Apple's own installer; its progress is not readable, so the % here is an estimate until the tools appear
// On Ubuntu:
//   syslibs    the Ubuntu packages the official toolchain needs (and git): pkexec apt-get — the system asks for the password;
//              apt reports its own progress (APT::Status-Fd), downloads and installs
//   toolchain  the newest Swift release for this Ubuntu from swift.org, unpacked for this user only (no root):
//              ~/.local/share/winswift-studio-linux/swift — main.js puts its usr/bin on the tools' PATH
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const WEIGHT = { syslibs: 25, toolchain: 75, clt: 100 };
const ORDER = ['clt', 'syslibs', 'toolchain'];
const DIR = path.join(os.tmpdir(), `winswift-setup-${process.getuid()}`);
const headers = () => ({ 'User-Agent': `WinSwift-Studio-Linux/${app.getVersion()}` });

let current = null;   // { parts, ctrl, procs, cancelled, running }

function snapshot() {
  if (!current) return { running: false, parts: [] };
  const parts = current.parts.map(p => ({ ...p }));
  const total = parts.reduce((s, p) => s + WEIGHT[p.id], 0) || 1;
  const done = parts.reduce((s, p) => s + WEIGHT[p.id] * ((p.state === 'ok' || p.state === 'skip') ? 1 : p.pct / 100), 0);
  return { running: current.running, cancelled: current.cancelled, overall: Math.min(100, (done / total) * 100), parts };
}

const mb = n => (n / 1048576).toFixed(0);

function run(file, args, opts = {}) {
  return new Promise(resolve => {
    let p, out = '';
    try { p = spawn(file, args, { ...opts, detached: true }); } catch (e) { return resolve({ code: -1, out: String(e.message) }); }
    current.procs.add(p);
    p.stdout?.setEncoding('utf8'); p.stderr?.setEncoding('utf8');
    p.stdout?.on('data', d => { out += d; opts.onData?.(d); });
    p.stderr?.on('data', d => { out += d; opts.onData?.(d); });
    p.on('error', e => { out += String(e.message); if (e.code === 'ENOENT') { current.procs.delete(p); resolve({ code: -2, out }); } });
    p.on('close', code => { current.procs.delete(p); resolve({ code: code ?? -1, out }); });
    opts.onSpawn?.(p);
  });
}

// ---- Ubuntu packages

async function installPackages(part, update, opts) {
  const pkgs = (opts.packages || []).filter(p => /^[a-z0-9][a-z0-9+.-]+$/.test(p));
  if (!pkgs.length) return;
  update({ text: pkgs.join(' '), phase: 'download' });
  // one password prompt for both: the package lists, then the packages; apt writes "dlstatus:" / "pmstatus:" lines
  const script = `export DEBIAN_FRONTEND=noninteractive; apt-get update -q && apt-get install -y -q -o APT::Status-Fd=1 ${pkgs.join(' ')}`;
  let buf = '';
  const r = await run('pkexec', ['/bin/sh', '-c', script], {
    onData: d => {
      buf += d;
      const lines = buf.split('\n'); buf = lines.pop();
      for (const line of lines) {
        const m = /^(dlstatus|pmstatus):[^:]*:([\d.]+):(.*)$/.exec(line.trim());
        if (!m) continue;
        const pct = +m[2];
        // downloading is the first half, unpacking and configuring the second
        if (m[1] === 'dlstatus') update({ pct: 5 + pct * 0.45, phase: 'download', text: m[3].slice(0, 90) });
        else update({ pct: 50 + pct * 0.5, phase: 'install', text: m[3].slice(0, 90) });
      }
    },
  });
  if (current.cancelled) throw new Error('cancelled');
  // pkexec: 126 = the password dialog was dismissed, 127 = no way to ask (no polkit agent) or not allowed
  if (r.code === -2 || /ENOENT/.test(r.out)) throw new Error('nopkexec:' + pkgs.join(' '));
  if (r.code === 126 || r.code === 127) throw new Error('auth');
  if (r.code !== 0) throw new Error(`apt-get ended with code ${r.code}.\n${r.out.split('\n').filter(l => /^E:|error/i.test(l)).slice(-6).join('\n')}\n\nsudo apt-get install ${pkgs.join(' ')}`);
}

// ---- the Swift toolchain

function freeBytes(dir) {
  try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch { return null; }
}

function ubuntuVersion() {
  try {
    const t = fs.readFileSync('/etc/os-release', 'utf8');
    if (!/^ID=(ubuntu|"ubuntu")$/m.test(t)) return null;
    return (/^VERSION_ID="?([\d.]+)"?$/m.exec(t) || [])[1] || null;
  } catch { return null; }
}

async function swiftDownload() {
  const ver = ubuntuVersion() || '24.04';
  const res = await fetch('https://www.swift.org/api/v1/install/releases.json', { headers: headers(), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`swift.org: HTTP ${res.status}`);
  const releases = await res.json();
  const name = `Ubuntu ${ver}`;
  const rel = [...releases].reverse().find(r => (r.platforms || []).some(p => p.name === name));
  if (!rel) throw new Error(`swift.org has no release for ${name}`);
  const tag = rel.tag;   // swift-6.4.3-RELEASE
  const arm = process.arch === 'arm64';
  const dir = `ubuntu${ver.replace('.', '')}${arm ? '-aarch64' : ''}`;
  const file = `${tag}-ubuntu${ver}${arm ? '-aarch64' : ''}.tar.gz`;
  return { version: rel.name, url: `https://download.swift.org/${tag.toLowerCase()}/${dir}/${tag}/${file}`, file: path.join(DIR, file) };
}

async function download(url, file, onPct) {
  const ctrl = current.ctrl = new AbortController();
  const res = await fetch(url, { headers: headers(), signal: ctrl.signal });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} — ${url}`);
  const total = +res.headers.get('content-length') || 0;
  try { if (total && fs.statSync(file).size === total) { ctrl.abort(); onPct(100); return; } } catch {}
  const tmp = file + '.part';
  const out = fs.createWriteStream(tmp, { mode: 0o600 });
  let received = 0;
  try {
    for await (const chunk of res.body) {
      received += chunk.length;
      if (!out.write(chunk)) await new Promise(r => out.once('drain', r));
      if (total) onPct((received / total) * 100, received, total);
    }
    await new Promise((resolve, reject) => out.end(e => (e ? reject(e) : resolve())));
  } catch (e) { out.destroy(); fs.rmSync(tmp, { force: true }); throw e; }
  if (total && received !== total) { fs.rmSync(tmp, { force: true }); throw new Error('The download was incomplete.'); }
  fs.renameSync(tmp, file);
  onPct(100);
}

async function installToolchain(part, update, opts) {
  update({ text: 'swift.org…' });
  const inst = await swiftDownload();
  // the archive (~1 GB) and what it unpacks to (~4 GB) must both fit, before anything is downloaded
  fs.mkdirSync(path.dirname(opts.swiftDir), { recursive: true });
  const need = 6 * 1073741824, free = freeBytes(path.dirname(opts.swiftDir)), freeTmp = freeBytes(DIR);
  if (free != null && freeTmp != null && (free < need || freeTmp < 1.2 * 1073741824)) throw new Error('space:' + Math.max(0, Math.ceil((need - free) / 1073741824)));
  // downloading: 80% of this part, unpacking the rest
  await download(inst.url, inst.file, (p, got, total) => update({ pct: p * 0.8, text: total ? `${mb(got)} / ${mb(total)} MB` : '' }));
  if (current.cancelled) return;
  const dest = opts.swiftDir;
  const next = dest + '.new';
  fs.rmSync(next, { recursive: true, force: true });
  fs.mkdirSync(next, { recursive: true });
  update({ pct: 80, phase: 'install', text: '' });
  // the archive goes through tar's stdin, so the % follows the bytes read
  const size = fs.statSync(inst.file).size;
  let read = 0;
  const r = await run('tar', ['-xzf', '-', '-C', next, '--strip-components=1'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    onSpawn: p => {
      const src = fs.createReadStream(inst.file);
      src.on('data', c => { read += c.length; update({ pct: 80 + 19 * (read / size) }); });
      src.on('error', () => p.stdin.destroy());
      src.pipe(p.stdin);
      p.stdin.on('error', () => {});
    },
  });
  if (current.cancelled) { fs.rmSync(next, { recursive: true, force: true }); throw new Error('cancelled'); }
  if (r.code !== 0 || !fs.existsSync(path.join(next, 'usr', 'bin', 'swiftc'))) {
    try { fs.rmSync(next, { recursive: true, force: true }); } catch {}   // tar's own message says why
    throw new Error(`Unpacking Swift failed.${r.out ? '\n' + r.out.trim().slice(0, 600) : ''}`);
  }
  fs.rmSync(dest, { recursive: true, force: true });
  fs.renameSync(next, dest);
  fs.rmSync(inst.file, { force: true });
}

// ---- macOS: Apple's Command Line Tools

/** The developer folder has a compiler (the Command Line Tools, or Xcode). */
function appleToolsReady() {
  try {
    const dir = execFileSync('/usr/bin/xcode-select', ['-p'], { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return !!dir && [path.join(dir, 'usr', 'bin', 'swiftc'), path.join(dir, 'Toolchains', 'XcodeDefault.xctoolchain', 'usr', 'bin', 'swiftc')].some(p => fs.existsSync(p));
  } catch { return false; }
}

async function installClt(part, update) {
  if (appleToolsReady()) return;
  // Apple's dialog: "Install" downloads about 1 GB and installs it; this only starts it
  await run('/usr/bin/xcode-select', ['--install']);
  update({ phase: 'wait-apple', approx: true, pct: 2, text: '' });
  const started = Date.now();
  // usually 5–20 minutes: the estimate approaches 95% and the part ends when the tools are there
  while (!current.cancelled) {
    await new Promise(r => setTimeout(r, 4000));
    if (appleToolsReady()) return;
    const min = (Date.now() - started) / 60000;
    if (min > 90) throw new Error("Apple's installer did not finish within 90 minutes. Run xcode-select --install in Terminal, then press Try Again.");
    update({ pct: 2 + 93 * (1 - Math.exp(-min / 8)) });
  }
  // Cancel stops waiting; Apple's installer goes on in its own window
  throw new Error('cancelled');
}

const INSTALL = { clt: installClt, syslibs: installPackages, toolchain: installToolchain };

/**
 * Installs the parts in order. `stillNeeded(id)` re-checks a part right before it starts; `onProgress(snapshot)`
 * follows every change; `afterPart` refreshes the tools' PATH.
 */
async function runSetup(ids, { onProgress, stillNeeded, afterPart, force = false, ...opts }) {
  if (current?.running) return snapshot();
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  current = { running: true, cancelled: false, procs: new Set(), ctrl: null,
    parts: ORDER.filter(id => ids.includes(id)).map(id => ({ id, state: 'wait', pct: 0, text: '', phase: 'download', approx: false })) };
  let last = 0;
  const emit = now => { if (now || Date.now() - last > 200) { last = Date.now(); onProgress(snapshot()); } };
  emit(true);
  for (const part of current.parts) {
    if (current.cancelled) { part.state = 'cancelled'; continue; }
    if (!force && stillNeeded && !(await stillNeeded(part.id))) { part.state = 'skip'; part.pct = 100; emit(true); continue; }
    part.state = 'run';
    emit(true);
    const update = patch => { Object.assign(part, patch); if (patch.pct != null) part.pct = Math.max(0, Math.min(100, patch.pct)); emit(false); };
    try {
      await INSTALL[part.id](part, update, opts);
      if (current.cancelled) throw new Error('cancelled');
      part.state = 'ok'; part.pct = 100; part.text = '';
    } catch (e) {
      part.state = current.cancelled || e.message === 'cancelled' || e.name === 'AbortError' ? 'cancelled' : 'error';
      part.error = part.state === 'error' ? String(e.message || e) : '';
    }
    try { await afterPart?.(part.id); } catch {}
    emit(true);
  }
  current.running = false;
  emit(true);
  return snapshot();
}

function cancelSetup() {
  if (!current?.running) return false;
  current.cancelled = true;
  current.ctrl?.abort();
  // tar and the download stop; apt under pkexec runs as root and finishes what it started
  for (const p of current.procs) { try { process.kill(-p.pid, 'SIGTERM'); } catch {} }
  return true;
}

module.exports = { runSetup, cancelSetup, setupState: snapshot, SETUP_PARTS: ORDER };
