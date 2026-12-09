'use strict';
// Settings ▸ Diagnostics: scans the Swift setup (compiler, libraries, C++ tools, Windows SDK, SourceKit, LLDB, git,
// the project's packages), shows each result as it finishes, and offers the fix — install, repair, fetch.
// The checks and fixes run in main.js (doctor:check / doctor:fix); this file words them in the UI language.

const DOCTOR = { results: new Map(), scanning: false, fixing: null, scannedAt: 0, host: null };

const DOCTOR_CHECKS = [
  ['swift', () => L('Kompilator Swift', 'Swift compiler')],
  ['stdlib', () => L('Biblioteki Swift (Foundation, Dispatch)', 'Swift libraries (Foundation, Dispatch)')],
  ['msvc', () => 'Visual Studio Build Tools (C++, linker)'],
  ['winsdk', () => 'Windows SDK'],
  ['compile', () => L('Próbna kompilacja i uruchomienie', 'Test build and run')],
  ['sourcekit', () => L('SourceKit-LSP (podpowiedzi i błędy na żywo)', 'SourceKit-LSP (completions and live issues)')],
  ['lldb', () => L('Debuger LLDB', 'LLDB debugger')],
  ['format', () => L('swift-format (formatowanie kodu)', 'swift-format (code formatting)')],
  ['git', () => L('Git (pakiety i kontrola wersji)', 'Git (packages and source control)')],
  ['winget', () => L('winget (instalator pakietów Windows)', 'winget (Windows package installer)')],
  ['devmode', () => L('Tryb dewelopera Windows', 'Windows Developer Mode')],
  ['project', () => L('Zależności projektu', 'Project dependencies')],
];

// the order "Fix All" goes in: the compiler first, the project last
const DOCTOR_FIX_ORDER = ['toolchain', 'buildtools', 'winsdk', 'git', 'restart-lsp', 'resolve', 'build', 'devmode'];

function doctorFixLabel(fix) {
  return {
    toolchain: L('Zainstaluj / napraw Swift', 'Install / Repair Swift'),
    buildtools: L('Doinstaluj Build Tools', 'Install Build Tools'),
    winsdk: L('Doinstaluj Windows SDK', 'Install Windows SDK'),
    git: L('Zainstaluj Git', 'Install Git'),
    devmode: L('Otwórz ustawienia Windows', 'Open Windows Settings'),
    winget: L('Pobierz winget', 'Get winget'),
    resolve: L('Pobierz pakiety', 'Fetch Packages'),
    build: L('Zbuduj pakiety', 'Build Packages'),
    'open-manifest': L('Otwórz Package.swift', 'Open Package.swift'),
    'restart-lsp': L('Uruchom ponownie', 'Restart'),
  }[fix] || '';
}

/** What a result means, in words: { text, log } */
function doctorDetail(id, r) {
  const d = r.data || {};
  const skipped = L('Pominięte — najpierw potrzebny jest kompilator Swift.', 'Skipped — the Swift compiler is needed first.');
  switch (id) {
    case 'swift':
      if (r.status === 'ok') return { text: `Swift ${d.version} — ${d.path}` };
      return d.path ? { text: L('swiftc.exe jest, ale nie działa:', 'swiftc.exe is there but does not work:'), log: d.log }
        : { text: L('Nie znaleziono swiftc.exe. Bez niego nie da się budować aplikacji.', 'swiftc.exe was not found. Apps cannot be built without it.') };
    case 'stdlib':
      if (r.status === 'skip') return { text: skipped };
      if (r.status === 'ok') return { text: L(`${d.count} modułów w ${d.path}`, `${d.count} modules in ${d.path}`) };
      return d.missing ? { text: L(`Brakuje modułów: ${d.missing.join(', ')}. Instalacja Swift jest niepełna.`, `Missing modules: ${d.missing.join(', ')}. The Swift installation is incomplete.`) }
        : { text: L('Nie znaleziono platformy Windows dla Swift (SDKROOT). Instalacja Swift jest niepełna.', 'The Swift Windows platform (SDKROOT) was not found. The Swift installation is incomplete.') };
    case 'msvc':
      return r.status === 'ok' ? { text: d.path }
        : { text: L('Brak kompilatora C++ i linkera Microsoft (MSVC). Swift potrzebuje ich do linkowania programów.', 'The Microsoft C++ compiler and linker (MSVC) are missing. Swift needs them to link programs.') };
    case 'winsdk':
      return r.status === 'ok' ? { text: `${d.version} — ${d.path}` }
        : { text: L('Brak Windows SDK (nagłówki i biblioteki systemu). Swift potrzebuje go do budowania.', 'The Windows SDK (system headers and libraries) is missing. Swift needs it to build.') };
    case 'compile': {
      if (r.status === 'skip') return { text: skipped };
      if (r.status === 'ok') { const s = (d.ms / 1000).toFixed(1); return { text: L(`Program z Foundation skompilował się i uruchomił (${s} s).`, `A program using Foundation was built and ran (${s} s).`) }; }
      const why = {
        timeout: L('Kompilacja trwała ponad 4 minuty i została przerwana.', 'The build took over 4 minutes and was stopped.'),
        msvc: L('Linkowanie nie powiodło się — brakuje narzędzi C++ (MSVC).', 'Linking failed — the C++ tools (MSVC) are missing.'),
        winsdk: L('Brakuje nagłówków lub bibliotek Windows SDK.', 'Windows SDK headers or libraries are missing.'),
        stdlib: L('Kompilator nie widzi bibliotek Swift (Foundation).', 'The compiler cannot see the Swift libraries (Foundation).'),
        runtime: L('Program się zbudował, ale nie znalazł bibliotek DLL Swift przy uruchomieniu.', 'The program was built but did not find the Swift DLLs when it started.'),
        run: L('Program się zbudował, ale nie wypisał oczekiwanego wyniku.', 'The program was built but did not print the expected output.'),
        internal: L('Sprawdzenie nie powiodło się.', 'The check failed.'),
      }[d.cause] || L('Kompilacja nie powiodła się.', 'The build failed.');
      return { text: why, log: d.log };
    }
    case 'sourcekit':
      if (r.status === 'skip') return { text: skipped };
      if (r.status === 'ok') return { text: d.path };
      if (r.status === 'warn') return { text: L('Jest zainstalowany, ale teraz nie działa dla tego projektu.', 'It is installed but not running for this project now.') };
      return { text: L('Brak sourcekit-lsp.exe — bez niego nie ma pełnych podpowiedzi ani błędów na żywo.', 'sourcekit-lsp.exe is missing — without it there are no full completions or live issues.') };
    case 'lldb':
      if (r.status === 'skip') return { text: skipped };
      if (r.status === 'ok') return { text: [d.version && `LLDB ${d.version}`, d.path].filter(Boolean).join(' — ') };
      return d.log ? { text: L('lldb.exe nie uruchamia się:', 'lldb.exe does not start:'), log: d.log }
        : { text: L('Brak lldb.exe — działa budowanie i uruchamianie, ale bez breakpointów i debugowania.', 'lldb.exe is missing — building and running work, but without breakpoints and debugging.') };
    case 'format':
      if (r.status === 'skip') return { text: skipped };
      return r.status === 'ok' ? { text: d.path } : { text: L('Brak swift-format — nie zadziała Formatuj plik ani formatowanie przy zapisie.', 'swift-format is missing — Format File and formatting on save will not work.') };
    case 'git':
      return r.status === 'ok' ? { text: d.path } : { text: L('Brak Git — nie da się pobierać pakietów Swift ani używać kontroli wersji.', 'Git is missing — Swift packages cannot be fetched and source control does not work.') };
    case 'winget':
      return r.status === 'ok' ? { text: L('Dostępny — naprawy zainstalują brakujące narzędzia automatycznie.', 'Available — the fixes install missing tools automatically.') }
        : { text: L('Niedostępny — naprawy otworzą strony pobierania.', 'Not available — the fixes open the download pages instead.') };
    case 'devmode':
      if (r.status === 'ok') return { text: L('Włączony.', 'On.') };
      return r.status === 'warn' ? { text: L('Wyłączony. Pakiety Swift (SwiftPM) potrzebują go do tworzenia dowiązań symbolicznych.', 'Off. Swift packages (SwiftPM) need it to create symbolic links.') }
        : { text: L('Wyłączony — potrzebny dopiero przy pakietach Swift.', 'Off — only needed for Swift packages.') };
    case 'project':
      if (r.status === 'skip') return { text: S.root ? skipped : L('Nie otwarto projektu.', 'No project is open.') };
      if (r.status === 'error') return { text: L('Package.swift ma błąd:', 'Package.swift has an error:'), log: d.log };
      if (r.status === 'warn') return { text: L(`Nie pobrano: ${d.missing.join(', ')}.`, `Not fetched: ${d.missing.join(', ')}.`) };
      return { text: d.deps ? L(`Wszystkie zależności są pobrane (${d.deps}).`, `All dependencies are fetched (${d.deps}).`) : L('Projekt nie ma zewnętrznych zależności.', 'The project has no external dependencies.') };
  }
  return { text: '' };
}

async function doctorRunCheck(id) {
  let r = await api.doctorCheck(id, S.root || null);
  // SourceKit is installed — is it also running for the open project?
  if (id === 'sourcekit' && r.status === 'ok' && S.root && !LSP.active && !LSP.starting) r = { status: 'warn', data: { ...r.data, fix: 'restart-lsp' } };
  DOCTOR.results.set(id, r);
  return r;
}

/** Scans everything; the page (if open) follows along. */
async function doctorScan() {
  if (DOCTOR.scanning) return;
  DOCTOR.scanning = true;
  DOCTOR.results.clear();
  renderDoctor();
  try {
    for (const [id] of DOCTOR_CHECKS) {
      DOCTOR.current = id;
      renderDoctor();
      await doctorRunCheck(id);
    }
  } finally {
    DOCTOR.scanning = false;
    DOCTOR.current = null;
    DOCTOR.scannedAt = Date.now();
    renderDoctor();
  }
}

function doctorProblems() {
  return DOCTOR_CHECKS.map(([id]) => [id, DOCTOR.results.get(id)]).filter(([, r]) => r && (r.status === 'error' || r.status === 'warn'));
}

/** Runs one fix; renderer-side ones (SourceKit, the build, the manifest) are done here. */
async function doctorFix(fix) {
  if (DOCTOR.fixing) return;
  DOCTOR.fixing = fix;
  renderDoctor();
  let res = { ok: true };
  try {
    if (['toolchain', 'buildtools', 'winsdk', 'git'].includes(fix)) { $('#settings-ov')?.remove(); startSetup([fix], { force: true }); return; }
    if (fix === 'restart-lsp') await restartSourceKit();
    else if (fix === 'build') { $('#settings-ov')?.remove(); runAction('build'); return; }
    else if (fix === 'open-manifest') { $('#settings-ov')?.remove(); openFile(S.root + '\\Package.swift'); return; }
    else res = await api.doctorFix(fix, S.root || null);
  } finally {
    DOCTOR.fixing = null;
  }
  if (res.opened) DOCTOR.note = L('Otworzyłem stronę lub ustawienia Windows — po instalacji kliknij „Skanuj ponownie”.', 'A download page or Windows Settings is open — click Scan Again after installing.');
  else if (!res.ok && res.cause === 'symlink') DOCTOR.note = L('Windows nie pozwolił utworzyć dowiązań symbolicznych w pakiecie. Włącz Tryb dewelopera (przycisk w wierszu „Tryb dewelopera Windows”) i spróbuj ponownie.', 'Windows did not allow the package’s symbolic links. Turn on Developer Mode (the button in the Windows Developer Mode row) and try again.') + (res.log ? '\n\n' + res.log : '');
  else if (!res.ok) DOCTOR.note = L('Naprawa się nie udała:', 'The fix did not work:') + (res.log ? '\n' + res.log : '');
  else DOCTOR.note = '';
  if (res.opened) { renderDoctor(); return; }
  // the toolchain may have moved: the status bar, SourceKit and the next build use the new one
  if (['toolchain', 'buildtools', 'winsdk', 'git'].includes(fix)) await updateToolchainLabel?.(true);
  await doctorScan();
}

async function doctorFixAll() {
  const fixes = [...new Set(doctorProblems().map(([, r]) => r.data?.fix).filter(Boolean))]
    .sort((a, b) => DOCTOR_FIX_ORDER.indexOf(a) - DOCTOR_FIX_ORDER.indexOf(b))
    .filter(f => f !== 'devmode' && f !== 'build' && f !== 'open-manifest');
  if (DOCTOR.fixing || !fixes.length) return;
  // installs go to the setup sheet (one % for all of them); the rest is fixed here
  const installs = fixes.filter(f => ['toolchain', 'buildtools', 'winsdk', 'git'].includes(f));
  if (installs.length) { $('#settings-ov')?.remove(); startSetup(installs); return; }
  for (const f of fixes) {
    DOCTOR.fixing = f;
    renderDoctor();
    try {
      if (f === 'restart-lsp') await restartSourceKit();
      else await api.doctorFix(f, S.root || null);
    } catch {}
  }
  DOCTOR.fixing = null;
  await updateToolchainLabel?.(true);
  await doctorScan();
}

const DOCTOR_ICON = { ok: '✓', warn: '!', error: '✕', info: 'i', skip: '–' };

/** Settings ▸ Diagnostics */
function renderDoctorTab(host) {
  DOCTOR.host = host;
  renderDoctor();
  if (!DOCTOR.scannedAt && !DOCTOR.scanning) doctorScan();
}

function renderDoctor() {
  const host = DOCTOR.host;
  if (!host || !host.isConnected || settingsTab !== 'doctor') return;
  const busy = DOCTOR.scanning || !!DOCTOR.fixing;
  const rows = DOCTOR_CHECKS.map(([id, title]) => {
    const r = DOCTOR.results.get(id);
    const running = DOCTOR.current === id;
    const st = r ? r.status : running ? 'run' : 'wait';
    const det = r ? doctorDetail(id, r) : { text: running ? L('Sprawdzam…', 'Checking…') : '' };
    const fix = r && (r.status === 'error' || r.status === 'warn' || r.status === 'info') ? r.data?.fix : null;
    const fixing = fix && DOCTOR.fixing === fix;
    return `<div class="dr-row dr-${st}">
      <span class="dr-ic">${st === 'run' ? '<span class="dr-spin"></span>' : DOCTOR_ICON[st] || ''}</span>
      <div class="dr-main"><div class="dr-title">${esc(title())}</div>
        ${det.text ? `<div class="dr-text" data-no-i18n>${esc(det.text)}</div>` : ''}
        ${det.log ? `<pre class="dr-log">${esc(det.log)}</pre>` : ''}</div>
      ${fix ? `<button class="btn small ${r.status === 'error' ? 'primary' : ''}" data-fix="${fix}" ${busy ? 'disabled' : ''}>${fixing ? '<span class="dr-spin"></span> ' : ''}${esc(doctorFixLabel(fix))}</button>` : ''}
    </div>`;
  }).join('');
  const problems = doctorProblems();
  const errors = problems.filter(([, r]) => r.status === 'error').length, warns = problems.length - errors;
  let summary = '';
  if (DOCTOR.fixing) summary = `<div class="dr-sum busy"><span class="dr-spin"></span> ${esc(L('Naprawiam… instalator może otworzyć własne okno — dokończ go, potem skanuję ponownie.', 'Fixing… the installer may open its own window — finish it, then the scan runs again.'))}</div>`;
  else if (DOCTOR.scanning) summary = `<div class="dr-sum busy"><span class="dr-spin"></span> ${esc(L('Skanuję środowisko Swift…', 'Scanning the Swift setup…'))}</div>`;
  else if (DOCTOR.scannedAt && !problems.length) summary = `<div class="dr-sum ok">${esc(L('Wszystko działa — możesz budować, uruchamiać i debugować aplikacje.', 'Everything works — you can build, run and debug apps.'))}</div>`;
  else if (DOCTOR.scannedAt) {
    const head = errors ? L(`Błędy: ${errors} · Ostrzeżenia: ${warns}`, `Errors: ${errors} · Warnings: ${warns}`) : L(`Ostrzeżenia: ${warns}`, `Warnings: ${warns}`);
    const tail = errors ? L('Użyj przycisków obok problemów albo „Napraw wszystko”.', 'Use the buttons next to the issues, or Fix All.')
      : L('Najważniejsze działa. Ostrzeżenia dotyczą dodatkowych funkcji.', 'The essentials work. The warnings are about extra features.');
    const canFixAll = problems.some(([, r]) => r.data?.fix && !['devmode', 'build', 'open-manifest'].includes(r.data.fix));
    summary = `<div class="dr-sum ${errors ? 'bad' : 'warn'}"><div><b data-no-i18n>${esc(head)}</b><div data-no-i18n>${esc(tail)}</div></div>${canFixAll ? `<button class="btn primary" data-a="fix-all">${esc(L('Napraw wszystko', 'Fix All'))}</button>` : ''}</div>`;
  }
  host.innerHTML = `<div class="dr">
    <div class="dr-head"><div><b>${esc(L('Diagnostyka środowiska Swift', 'Swift setup diagnostics'))}</b>
      <div class="st-note">${esc(L('Sprawdza kompilator, biblioteki i narzędzia potrzebne do budowania, a na końcu mówi, co nie działa i jak to naprawić.', 'Checks the compiler, libraries and tools needed to build, then tells you what is wrong and how to fix it.'))}</div></div>
      <button class="btn small" data-a="scan" ${busy ? 'disabled' : ''}>${esc(DOCTOR.scannedAt ? L('Skanuj ponownie', 'Scan Again') : L('Skanuj', 'Scan'))}</button></div>
    <div class="dr-list">${rows}</div>
    ${summary}
    ${DOCTOR.note ? `<pre class="dr-log dr-note" data-no-i18n>${esc(DOCTOR.note)}</pre>` : ''}
  </div>`;
  host.querySelector('[data-a=scan]').onclick = () => { DOCTOR.note = ''; doctorScan(); };
  host.querySelector('[data-a=fix-all]')?.addEventListener('click', () => doctorFixAll());
  host.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => doctorFix(b.dataset.fix));
}

api.on('doctor:progress', ({ text }) => {
  // the Windows SDK download: the last line under the summary
  const line = String(text || '').trim().split(/\r?\n/).pop();
  if (line && DOCTOR.fixing === 'winsdk') { DOCTOR.note = line; renderDoctor(); }
});

/** Console: `doctor` — the same scan, printed. */
async function conDoctor() {
  conOut(L('Skanuję środowisko Swift…', 'Scanning the Swift setup…'), 'c-sys');
  await doctorScan();
  for (const [id, title] of DOCTOR_CHECKS) {
    const r = DOCTOR.results.get(id);
    if (!r) continue;
    const det = doctorDetail(id, r);
    const line = `  ${(DOCTOR_ICON[r.status] || ' ').padEnd(2)}${title()}${det.text ? ' — ' + det.text : ''}`;
    if (r.status === 'error') conErr(line); else conOut(line);
    if (det.log) conOut(det.log.split('\n').map(l => '       ' + l).join('\n'), 'c-sys');
  }
  const problems = doctorProblems();
  conOut(problems.length ? L('Naprawa: Ustawienia ▸ Diagnostyka (polecenie settings doctor).', 'To fix: Settings ▸ Diagnostics (command: settings doctor).')
    : L('Wszystko działa — możesz budować, uruchamiać i debugować aplikacje.', 'Everything works — you can build, run and debug apps.'));
}
