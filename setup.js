// First-run setup: installs what building Swift on Windows needs — the Swift toolchain, the Visual Studio Build Tools
// (C++ linker), the Windows SDK and Git — straight from the official sources, with a % for every part.
//   Swift      swift.org's newest release, its installer run silently, per user (no administrator rights)
//   Build Tools  Microsoft's vs_BuildTools.exe; Windows asks for consent (UAC) and shows its own window too
//   Windows SDK  scripts/fetch-winsdk.js, per user
//   Git        the portable MinGit from git-for-windows, unpacked to %LOCALAPPDATA%\Programs\MinGit
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const WEIGHT = { toolchain: 50, buildtools: 30, winsdk: 12, git: 8 };
const ORDER = ['toolchain', 'buildtools', 'winsdk', 'git'];
const DIR = path.join(os.tmpdir(), 'WinSwift-Setup');
// disk space a part needs on the system drive while it installs (download + installed files), in GB
const NEED_GB = { toolchain: 5, buildtools: 4, winsdk: 2, git: 0.5 };
function freeBytes(dir) {
  try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch { return null; }
}
const headers = () => ({ 'User-Agent': `WinSwift-Studio/${app.getVersion()}` });

// test hook (SWIFTCODE_DEBUG=1 + SWIFTCODE_SETUP_ROOT): Git and the SDK go to a test folder, not the real places
const TEST_ROOT = process.env.SWIFTCODE_DEBUG && process.env.SWIFTCODE_SETUP_ROOT;
let current = null;   // { parts, ctrl, procs, cancelled }

function snapshot() {
  if (!current) return { running: false, parts: [] };
  const parts = current.parts.map(p => ({ ...p }));
  const total = parts.reduce((s, p) => s + WEIGHT[p.id], 0) || 1;
  const done = parts.reduce((s, p) => s + WEIGHT[p.id] * ((p.state === 'ok' || p.state === 'skip') ? 1 : p.pct / 100), 0);
  return { running: current.running, cancelled: current.cancelled, overall: Math.min(100, (done / total) * 100), parts };
}

async function download(url, file, onPct) {
  const ctrl = current.ctrl = new AbortController();
  const res = await fetch(url, { headers: headers(), signal: ctrl.signal });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} — ${url}`);
  const total = +res.headers.get('content-length') || 0;
  // already downloaded by an earlier attempt
  try { if (total && fs.statSync(file).size === total) { ctrl.abort(); onPct(100); return file; } } catch {}
  const tmp = file + '.part';
  const out = fs.createWriteStream(tmp);
  let received = 0, writeError = null;
  out.on('error', e => { writeError = e; });
  try {
    for await (const chunk of res.body) {
      if (writeError) throw writeError;
      received += chunk.length;
      if (!out.write(chunk)) await new Promise(r => out.once('drain', r));
      if (total) onPct((received / total) * 100, received, total);
    }
    await new Promise((resolve, reject) => out.end(e => (e ? reject(e) : resolve())));
  } catch (e) {
    out.destroy();
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  if (total && received !== total) { fs.rmSync(tmp, { force: true }); throw new Error('The download was incomplete.'); }
  fs.rmSync(file, { force: true });
  fs.renameSync(tmp, file);
  onPct(100);
  return file;
}

function run(file, args, opts = {}) {
  return new Promise(resolve => {
    let p, out = '';
    try { p = spawn(file, args, { windowsHide: true, ...opts }); } catch (e) { return resolve({ code: -1, out: String(e.message) }); }
    current.procs.add(p);
    p.stdout?.setEncoding('utf8'); p.stderr?.setEncoding('utf8');
    p.stdout?.on('data', d => { out += d; opts.onData?.(d); });
    p.stderr?.on('data', d => { out += d; opts.onData?.(d); });
    p.on('error', e => { out += String(e.message); });
    p.on('close', code => { current.procs.delete(p); resolve({ code: code ?? -1, out }); });
  });
}

const mb = n => (n / 1048576).toFixed(0);

// ---- the parts

async function swiftInstaller() {
  const res = await fetch('https://www.swift.org/api/v1/install/releases.json', { headers: headers(), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`swift.org: HTTP ${res.status}`);
  const releases = await res.json();
  const rel = [...releases].reverse().find(r => (r.platforms || []).some(p => p.platform === 'Windows'));
  if (!rel) throw new Error('swift.org lists no Windows release');
  const tag = rel.tag;   // swift-6.4.3-RELEASE
  const arm = process.arch === 'arm64';
  const plat = arm ? 'windows10-arm64' : 'windows10';
  return { version: rel.name, url: `https://download.swift.org/${tag.toLowerCase()}/${plat}/${tag}/${tag}-${plat}.exe`, file: path.join(DIR, `${tag}-${plat}.exe`) };
}

async function installToolchain(part, update, opts = {}) {
  update({ text: 'swift.org…' });
  const inst = await swiftInstaller();
  update({ version: inst.version });
  // downloading: 80% of this part
  await download(inst.url, inst.file, (p, got, total) => update({ pct: p * 0.8, text: total ? `${mb(got)} / ${mb(total)} MB` : '' }));
  if (current.cancelled) return;
  // the installer's log says how many packages it applies, and when each one is done
  const log = path.join(DIR, 'swift-install.log');
  fs.rmSync(log, { force: true });
  update({ pct: 80, phase: 'install', text: '' });
  const poll = setInterval(() => {
    let t = '';
    try { t = fs.readFileSync(log, 'utf16le'); if (!/Planned|Applying|Apply/.test(t)) t = fs.readFileSync(log, 'utf8'); } catch { return; }
    const planned = (t.match(/Planned package: .*execute: Install/g) || []).length || 6;
    const applied = (t.match(/Applying execute package:/g) || []).length;
    update({ pct: 80 + 19 * Math.min(1, applied / planned) });
  }, 1500);
  // the same version is already there (a repair from Diagnostics): the installer puts back what is missing
  const repair = opts.swiftVersion && opts.swiftVersion === inst.version;
  const r = await run(inst.file, [...(repair ? ['/repair'] : []), '/quiet', '/norestart', '/log', log]);
  clearInterval(poll);
  if (r.code === 1602 || current.cancelled) throw new Error('cancelled');
  if (r.code !== 0 && r.code !== 3010) throw new Error(`The Swift installer ended with code ${r.code}. Log: ${log}`);
}

async function installBuildTools(part, update) {
  const file = path.join(DIR, 'vs_BuildTools.exe');
  await download('https://aka.ms/vs/17/release/vs_BuildTools.exe', file, p => update({ pct: p * 0.05 }));
  if (current.cancelled) return;
  update({ pct: 5, phase: 'install', approx: true, text: '' });
  // the Visual Studio installer needs administrator rights: Windows asks (UAC); it shows its own progress window
  const args = ['--passive', '--wait', '--norestart', '--nocache', '--add', 'Microsoft.VisualStudio.Workload.VCTools', '--includeRecommended'];
  const ps = `$p = Start-Process -FilePath '${file.replace(/'/g, "''")}' -ArgumentList '${args.join(' ')}' -Verb RunAs -Wait -PassThru; exit $p.ExitCode`;
  // the % follows the time: a C++ Build Tools install usually takes 5–10 minutes
  const t0 = Date.now();
  const tick = setInterval(() => update({ pct: 5 + 93 * (1 - Math.exp(-(Date.now() - t0) / 240000)) }), 1000);
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
  clearInterval(tick);
  if (/canceled by the user|anulowan/i.test(r.out)) throw new Error('uac');
  if (r.code !== 0 && r.code !== 3010) throw new Error(`The Visual Studio installer ended with code ${r.code}.${r.out ? '\n' + r.out.trim().slice(0, 600) : ''}`);
}

async function installWinSdk(part, update) {
  let tail = '';
  const r = await run(process.execPath, [path.join(__dirname, 'scripts', 'fetch-winsdk.js'), ...(TEST_ROOT ? [path.join(TEST_ROOT, 'WinSDK')] : [])], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    onData: d => {
      tail = (tail + d).slice(-4000);
      for (const m of d.matchAll(/@@pct (\d+)/g)) update({ pct: +m[1] });
      const line = d.split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('@@')).pop();
      if (line) update({ text: line.replace(/…\s*(ok.*)?$/, '…').slice(0, 90) });
    },
  });
  if (current.cancelled) throw new Error('cancelled');
  if (r.code !== 0) throw new Error(tail.split(/\r?\n/).filter(s => s && !s.startsWith('@@')).slice(-6).join('\n') || `fetch-winsdk exited with ${r.code}`);
}

async function installGit(part, update) {
  const res = await fetch('https://api.github.com/repos/git-for-windows/git/releases/latest', { headers: headers(), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`GitHub: HTTP ${res.status}`);
  const rel = await res.json();
  const arch = process.arch === 'arm64' ? 'arm64' : '64-bit';
  const asset = (rel.assets || []).find(a => new RegExp(`^MinGit-[\\d.]+-${arch}\\.zip$`).test(a.name));
  if (!asset) throw new Error('No MinGit download in the newest Git for Windows release');
  const file = path.join(DIR, asset.name);
  await download(asset.browser_download_url, file, (p, got, total) => update({ pct: p * 0.9, text: total ? `${mb(got)} / ${mb(total)} MB` : '' }));
  if (current.cancelled) return;
  update({ pct: 90, phase: 'install', text: '' });
  const dest = TEST_ROOT ? path.join(TEST_ROOT, 'MinGit') : path.join(process.env.LOCALAPPDATA || os.homedir(), 'Programs', 'MinGit');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  const r = await run(tar, ['-xf', file, '-C', dest]);
  if (r.code !== 0 || !fs.existsSync(path.join(dest, 'cmd', 'git.exe'))) throw new Error(`Unpacking MinGit failed.${r.out ? '\n' + r.out.trim() : ''}`);
}

const INSTALL = { toolchain: installToolchain, buildtools: installBuildTools, winsdk: installWinSdk, git: installGit };

/**
 * Installs the parts in order. `stillNeeded(id)` re-checks a part right before it starts (the Build Tools may
 * bring the Windows SDK along). `onProgress(snapshot)` follows every change; `afterPart` refreshes the tools' PATH.
 */
async function runSetup(ids, { onProgress, stillNeeded, afterPart, force = false, swiftVersion = '' }) {
  if (current?.running) return snapshot();
  fs.mkdirSync(DIR, { recursive: true });
  current = { running: true, cancelled: false, procs: new Set(), ctrl: null,
    parts: ORDER.filter(id => ids.includes(id)).map(id => ({ id, state: 'wait', pct: 0, text: '', phase: 'download', approx: false })) };
  let last = 0;
  const emit = force => { if (force || Date.now() - last > 200) { last = Date.now(); onProgress(snapshot()); } };
  emit(true);
  for (const part of current.parts) {
    if (current.cancelled) { part.state = 'cancelled'; continue; }
    if (!force && stillNeeded && !(await stillNeeded(part.id))) { part.state = 'skip'; part.pct = 100; emit(true); continue; }
    part.state = 'run';
    emit(true);
    // a full disk breaks the installers half-way (and Windows with them): say so before downloading
    const free = freeBytes(DIR), need = NEED_GB[part.id] * 1073741824;
    if (free != null && free < need) {
      part.state = 'error'; part.error = 'space:' + Math.max(1, Math.ceil((need - free) / 1073741824)); emit(true);
      continue;
    }
    const update = patch => { Object.assign(part, patch); if (patch.pct != null) part.pct = Math.max(0, Math.min(100, patch.pct)); emit(false); };
    try {
      await INSTALL[part.id](part, update, { swiftVersion });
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
  // the Swift installer and the SDK fetcher (the elevated Visual Studio installer has its own Cancel)
  for (const p of current.procs) execFile('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {});
  return true;
}

module.exports = { runSetup, cancelSetup, setupState: snapshot, SETUP_PARTS: ORDER };
