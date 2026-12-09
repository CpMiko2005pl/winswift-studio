'use strict';
// "Getting WinSwift Studio ready": on a new PC everything building Swift needs installs by itself — the Swift
// toolchain, the C++ Build Tools, the Windows SDK and Git — with a % for each part and for the whole setup.
// The work runs in the main process (setup.js); this sheet only shows it. Hide keeps it going in the status bar.

const SETUP = { state: null, hidden: false, startedHere: false };

const SETUP_NAMES = {
  toolchain: () => L('Kompilator Swift', 'Swift compiler'),
  buildtools: () => 'Visual Studio Build Tools (C++)',
  winsdk: () => 'Windows SDK',
  git: () => 'Git',
  syslibs: () => L('Pakiety systemowe Ubuntu', 'Ubuntu system packages'),
  clt: () => 'Xcode Command Line Tools',
};
const SETUP_NOTES = {
  toolchain: () => OS_KIND === 'linux' ? L('Oficjalny Swift dla Ubuntu ze swift.org — około 1 GB, tylko dla Ciebie, bez hasła.', 'The official Swift for Ubuntu from swift.org — about 1 GB, just for you, no password.')
    : L('Oficjalny Swift dla Windows ze swift.org — około 2 GB, bez uprawnień administratora.', 'The official Swift for Windows from swift.org — about 2 GB, no administrator rights.'),
  syslibs: () => L('Linker, biblioteki i git z repozytorium Ubuntu. System zapyta o hasło administratora.', 'The linker, libraries and git from Ubuntu’s archive. The system asks for the administrator password.'),
  clt: () => L('Swift, clang i git od Apple. macOS pokaże własne okno instalacji.', 'Swift, clang and git from Apple. macOS shows its own installer window.'),
  buildtools: () => L('Linker i biblioteki C++ od Microsoftu. Windows zapyta o zgodę administratora i pokaże własne okno postępu.', 'Microsoft’s C++ linker and libraries. Windows asks for administrator consent and shows its own progress window.'),
  winsdk: () => L('Nagłówki i biblioteki systemu Windows — instalowane tylko dla Ciebie.', 'Windows system headers and libraries — installed just for you.'),
  git: () => L('Do pobierania pakietów Swift i kontroli wersji.', 'For Swift packages and source control.'),
};

function setupSheet() {
  let ov = $('#setup-sheet');
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'overlay modal';
    ov.id = 'setup-sheet';
    ov.innerHTML = '<div class="sheet setup-sheet"></div>';
    document.body.appendChild(ov);
  }
  return ov;
}

function setupPartStatus(p) {
  const pct = `${Math.floor(p.pct)}%`;
  switch (p.state) {
    case 'wait': return L('Czeka', 'Waiting');
    case 'skip': return L('Już jest', 'Already there');
    case 'ok': return L('Zainstalowano', 'Installed');
    case 'cancelled': return L('Anulowano', 'Cancelled');
    case 'missing': return L('Brakuje', 'Missing');
    case 'error': return L('Błąd', 'Failed');
  }
  if (p.phase === 'wait-apple') return L('Czekam na instalator Apple…', 'Waiting for Apple’s installer…');
  if (p.phase === 'install') return (p.approx ? '≈ ' : '') + L(`Instaluję… ${pct}`, `Installing… ${pct}`);
  return L(`Pobieram… ${pct}`, `Downloading… ${pct}`);
}

function renderSetup() {
  const s = SETUP.state;
  updateSetupBadge();
  const ov = $('#setup-sheet');
  if (!ov || !s || SETUP.hidden) return;
  const box = ov.querySelector('.setup-sheet');
  const overall = Math.floor(s.overall || 0);
  const failed = s.parts.filter(p => p.state === 'error');
  const cancelled = s.parts.some(p => p.state === 'cancelled' || p.state === 'missing');
  const allDone = !s.running && !failed.length && !cancelled;
  const title = s.running ? L('Przygotowuję WinSwift Studio', 'Getting WinSwift Studio ready')
    : allDone ? L('Wszystko zainstalowane', 'Everything is installed')
    : failed.length ? L('Nie wszystko się zainstalowało', 'Not everything installed') : L('Instalacja przerwana', 'Setup stopped');
  const text = s.running ? L('Instaluję wszystko, czego potrzeba do budowania aplikacji w Swift. Możesz ukryć to okno — instalacja trwa dalej, a postęp widać na pasku stanu.', 'Installing everything needed to build Swift apps. You can hide this window — setup keeps going and the status bar shows the progress.')
    : allDone ? L('Możesz budować i uruchamiać aplikacje (Ctrl+R).', 'You can build and run apps now (Ctrl+R).')
    : failed.length ? L('Szczegóły są przy części, która się nie udała. Spróbuj ponownie albo otwórz Diagnostykę.', 'The details are next to the part that failed. Try again, or open Diagnostics.')
    : L('Możesz wznowić instalację w każdej chwili: Produkt ▸ Install Swift Toolchain… albo Ustawienia ▸ Diagnostyka.', 'You can resume any time: Product ▸ Install Swift Toolchain… or Settings ▸ Diagnostics.');
  const rows = s.parts.map(p => `<div class="su-row su-${p.state}">
      <div class="su-line"><b>${esc(SETUP_NAMES[p.id]())}</b><span class="su-st">${esc(setupPartStatus(p))}</span></div>
      <div class="upd-bar"><div style="width:${p.state === 'skip' ? 100 : p.pct}%"></div></div>
      <div class="su-note">${esc(p.state === 'error' ? p.error === 'uac' ? L('Nie udzielono zgody administratora (UAC).', 'Administrator consent (UAC) was not given.') : p.error === 'auth' ? L('Nie podano hasła administratora — instalacja pakietów się nie odbyła.', 'The administrator password was not given — the packages were not installed.')
      : /^space:/.test(p.error) ? L(`Za mało miejsca na dysku: Swift potrzebuje około 6 GB. Zwolnij jeszcze około ${p.error.slice(6)} GB i spróbuj ponownie.`, `Not enough disk space: Swift needs about 6 GB. Free about ${p.error.slice(6)} GB more and try again.`)
      : /^nopkexec:/.test(p.error) ? L(`Ten system nie może zapytać o hasło (brak pkexec). Zainstaluj pakiety w terminalu: sudo apt-get install ${p.error.slice(9)}`, `This system cannot ask for the password (pkexec is missing). Install the packages in a terminal: sudo apt-get install ${p.error.slice(9)}`) : p.error : p.text || SETUP_NOTES[p.id]())}</div>
    </div>`).join('');
  box.innerHTML = `
    <div class="sheet-title">${esc(title)}</div>
    <p class="sheet-text">${esc(text)}</p>
    <div class="su-total"><div class="upd-bar big"><div style="width:${overall}%"></div></div><span>${overall}%</span></div>
    <div class="su-list">${rows}</div>
    <div class="sheet-buttons">
      ${s.running ? `<button class="btn" data-a="cancel">${esc(L('Anuluj', 'Cancel'))}</button><div class="spacer"></div><button class="btn primary" data-a="hide">${esc(L('Ukryj', 'Hide'))}</button>`
      : `${failed.length || cancelled ? `<button class="btn" data-a="doctor">${esc(L('Diagnostyka', 'Diagnostics'))}</button>` : ''}<div class="spacer"></div>
         ${failed.length || cancelled ? `<button class="btn" data-a="close">${esc(L('Później', 'Later'))}</button><button class="btn primary" data-a="retry">${esc(L('Spróbuj ponownie', 'Try Again'))}</button>` : `<button class="btn primary" data-a="close">${esc(L('Gotowe', 'Done'))}</button>`}`}
    </div>`;
  box.querySelector('[data-a=cancel]')?.addEventListener('click', () => { localStorage.setItem('winswift.setupDeclined', '1'); api.setupCancel(); });
  box.querySelector('[data-a=hide]')?.addEventListener('click', () => { SETUP.hidden = true; ov.classList.remove('show'); updateSetupBadge(); });
  box.querySelector('[data-a=close]')?.addEventListener('click', () => ov.classList.remove('show'));
  box.querySelector('[data-a=doctor]')?.addEventListener('click', () => { ov.classList.remove('show'); showSettings('doctor'); });
  box.querySelector('[data-a=retry]')?.addEventListener('click', () => startSetup(SETUP.force ? s.parts.filter(p => p.state !== 'ok').map(p => p.id) : undefined, { force: SETUP.force }));
}

/** The status bar while the sheet is hidden: "Installing Swift… 42%" (click = show the sheet again). */
function updateSetupBadge() {
  let b = $('#setup-badge');
  const s = SETUP.state;
  const show = s && s.running && SETUP.hidden;
  if (!show) { b?.remove(); return; }
  if (!b) {
    b = document.createElement('span');
    b.id = 'setup-badge';
    b.className = 'act-bg on setup-badge';
    b.onclick = () => showSetupSheet();
    $('#act-bg').after(b);
  }
  const part = s.parts.find(p => p.state === 'run');
  b.textContent = `${part ? SETUP_NAMES[part.id]() : L('Instalacja', 'Setup')} · ${Math.floor(s.overall)}%`;
  b.title = L('Instalacja składników — kliknij, aby pokazać', 'Setup — click to show');
}

function showSetupSheet() {
  SETUP.hidden = false;
  setupSheet().classList.add('show');
  renderSetup();
}

api.on('setup:progress', s => {
  const wasRunning = SETUP.state?.running;
  SETUP.state = s;
  renderSetup();
  if (wasRunning && !s.running) setupFinished(s);
});

async function setupFinished(s) {
  await updateToolchainLabel(true);
  if (S.root) setStatus('ready');
  const ok = !s.parts.some(p => p.state === 'error' || p.state === 'cancelled');
  if (ok) {
    localStorage.removeItem('winswift.setupDeclined');
    toast(L('Wszystko zainstalowane — możesz budować aplikacje (Ctrl+R)', 'Everything is installed — you can build apps now (Ctrl+R)'), 6000);
    if (S.root && !LSP.active && !LSP.starting) lspStartProject(S.root);
  }
  // hidden while it ran: a failure brings the sheet back
  if (!ok && SETUP.hidden && s.parts.some(p => p.state === 'error')) showSetupSheet();
  if (typeof DOCTOR !== 'undefined' && DOCTOR.scannedAt) doctorScan();
}

/** Installs the parts given (default: whatever is missing). */
async function startSetup(parts, { force = false } = {}) {
  const need = parts && parts.length ? parts : await api.setupNeeded();
  if (!need.length) {
    toast(L('Swift i narzędzia są już zainstalowane', 'Swift and its tools are already installed'));
    return false;
  }
  SETUP.state = { running: true, overall: 0, parts: need.map(id => ({ id, state: 'wait', pct: 0, text: '' })) };
  showSetupSheet();
  SETUP.force = force;
  api.setupRun(need, force);
  return true;
}

/** At startup: anything missing installs by itself (unless setup was cancelled before — then it only asks). */
async function setupAtStartup() {
  const st = await api.setupState();
  if (st.running) { SETUP.state = st; SETUP.hidden = true; renderSetup(); return; }
  const need = await api.setupNeeded();
  if (!need.length) return;
  if (localStorage.getItem('winswift.setupDeclined')) {
    SETUP.state = { running: false, overall: 0, parts: need.map(id => ({ id, state: 'missing', pct: 0, text: '' })) };
    showSetupSheet();
    return;
  }
  startSetup(need);
}
