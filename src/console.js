'use strict';
// Debug area ▸ console: when nothing runs, the field at the bottom takes commands.
//  • the same names as in a terminal and Xcode where they exist: swift build / run / test / package …, swiftc …
//  • LLDB commands (po, p, bt, frame variable…) while the program is paused at a breakpoint (debugger.js)
//  • WinSwift's own: help, issues, fix, open, ls, clear, lang…
// While a program runs, the field is its standard input (as before).

const CON = { history: [], at: -1, busy: false, draft: '' };

const conOut = (text, cls = '') => consoleWrite(text.endsWith('\n') ? text : text + '\n', cls);
const conErr = text => conOut(text, 'c-err');

function conArgs(line) {
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(line))) out.push(m[1] != null ? m[1].replace(/\\(.)/g, '$1') : m[2] != null ? m[2] : m[3]);
  return out;
}

const needProject = () => { if (S.root) return true; conErr(L('Najpierw otwórz projekt (File ▸ Open Folder…).', 'Open a project first (File ▸ Open Folder…).')); return false; };

// [name, usage, Polish help, English help, run(args, line), group]
const CON_COMMANDS = [
  ['swift build', 'swift build [-c release]', 'Buduje projekt — to samo co Product ▸ Build (Ctrl+B). Z dodatkowymi opcjami w pakiecie Swift uruchamia prawdziwe swift build.',
    'Builds the project — same as Product ▸ Build (Ctrl+B). With extra options in a Swift package it runs the real swift build.',
    a => (a.length > 2 && S.isPackage ? conSwift(a) : needProject() && runAction('build')), 'swift'],
  ['swift run', 'swift run', 'Buduje i uruchamia — to samo co Product ▸ Run (Ctrl+R).', 'Builds and runs — same as Product ▸ Run (Ctrl+R).',
    a => (a.length > 2 && S.isPackage ? conSwift(a) : needProject() && runAction('run')), 'swift'],
  ['swift test', 'swift test [--filter NAME]', 'Uruchamia testy pakietu Swift (XCTest / Swift Testing).', 'Runs the Swift package tests (XCTest / Swift Testing).', a => conSwift(a), 'swift'],
  ['swift package', 'swift package clean | resolve | update | reset | describe…', 'Polecenia pakietu: clean czyści build, resolve/update/reset — zależności. Pozostałe idą do prawdziwego swift package.',
    'Package commands: clean deletes the build, resolve/update/reset handle dependencies. Others go to the real swift package.', a => conPackage(a), 'swift'],
  ['swift', 'swift --version | swift <command>', 'Każde inne polecenie swift uruchamia prawdziwe narzędzie w folderze projektu.', 'Any other swift command runs the real tool in the project folder.', a => conSwift(a), 'swift'],
  ['swiftc', 'swiftc <files> [options]', 'Kompilator Swift, uruchamiany w folderze projektu (np. swiftc --version, swiftc -parse main.swift).', 'The Swift compiler, run in the project folder (e.g. swiftc --version, swiftc -parse main.swift).', a => conSwift(a), 'swift'],
  ['build', 'build', 'Product ▸ Build (Ctrl+B).', 'Product ▸ Build (Ctrl+B).', () => needProject() && runAction('build'), 'xcode'],
  ['run', 'run', 'Product ▸ Run (Ctrl+R).', 'Product ▸ Run (Ctrl+R).', () => needProject() && runAction('run'), 'xcode'],
  ['clean', 'clean', 'Product ▸ Clean Build Folder (Ctrl+Shift+K).', 'Product ▸ Clean Build Folder (Ctrl+Shift+K).', () => needProject() && cleanAction().then(() => conOut(L('Wyczyszczono folder build.', 'Build folder cleaned.'))), 'xcode'],
  ['stop', 'stop', 'Zatrzymuje budowanie, program albo polecenie z konsoli (Ctrl+.).', 'Stops the build, the program or a console command (Ctrl+.).', () => conStop(), 'xcode'],
  ['po', 'po <expression>', 'LLDB: wypisuje obiekt (tylko gdy program stoi na breakpoincie).', 'LLDB: prints an object (only while paused at a breakpoint).', null, 'lldb'],
  ['p', 'p <expression>', 'LLDB: wypisuje wartość ze szczegółami typu.', 'LLDB: prints a value with its type.', null, 'lldb'],
  ['bt', 'bt', 'LLDB: stos wywołań bieżącego wątku.', 'LLDB: the call stack of the current thread.', null, 'lldb'],
  ['frame variable', 'frame variable [name]', 'LLDB: zmienne bieżącej ramki (skrót: v).', 'LLDB: variables of the current frame (short: v).', null, 'lldb'],
  ['continue', 'continue | next | step | finish', 'LLDB: wznów, krok nad, krok do środka, wyjdź z funkcji (c, n, s).', 'LLDB: resume, step over, step into, step out (c, n, s).', null, 'lldb'],
  ['help', 'help [command]', 'Lista poleceń albo opis jednego.', 'Lists the commands or describes one.', a => conHelp(a.slice(1).join(' ')), 'app'],
  ['issues', 'issues [errors | warnings]', 'Ponumerowana lista problemów (błędy i ostrzeżenia).', 'A numbered list of the issues (errors and warnings).', a => conIssues(a[1]), 'app'],
  ['fix', 'fix <number>', 'Otwiera podgląd poprawki dla problemu o tym numerze z listy issues.', 'Opens the fix preview for that issue number from the issues list.', a => conFix(a[1]), 'app'],
  ['open', 'open <file name>', 'Otwiera plik projektu po nazwie (wystarczy fragment).', 'Opens a project file by name (part of it is enough).', a => conOpen(a.slice(1).join(' ')), 'app'],
  ['ls', 'ls [filter]', 'Pliki projektu.', 'The project files.', a => conLs(a.slice(1).join(' ')), 'app'],
  ['pwd', 'pwd', 'Folder projektu.', 'The project folder.', () => conOut(S.root || L('Brak otwartego projektu.', 'No project open.')), 'app'],
  ['clear', 'clear', 'Czyści konsolę (Ctrl+K).', 'Clears the console (Ctrl+K).', () => consoleClear(), 'app'],
  ['history', 'history', 'Ostatnie polecenia (strzałki ↑ ↓ przywołują je w polu).', 'Recent commands (↑ ↓ bring them back in the field).', () => conOut(CON.history.map((h, i) => `${String(i + 1).padStart(3)}  ${h}`).join('\n') || L('Historia jest pusta.', 'The history is empty.')), 'app'],
  ['lang', 'lang [pl | en | de | uk | ru | es | fr | it | pt]', 'Pokazuje albo zmienia język aplikacji (działa po ponownym uruchomieniu okna).', 'Shows or changes the app language (after the window restarts).', a => conLang(a[1]), 'app'],
  ['settings', 'settings', 'Otwiera ustawienia (Ctrl+,).', 'Opens Settings (Ctrl+,).', args => showSettings(['general', 'themes', 'text', 'keys', 'locations', 'doctor', 'license'].includes(args[0]) ? args[0] : undefined), 'app'],
  ['doctor', 'doctor', 'Sprawdza instalację Swifta i narzędzi i mówi, co nie działa (naprawa: Ustawienia ▸ Diagnostyka).', 'Checks the Swift and tools installation and says what is wrong (fixes: Settings ▸ Diagnostics).', () => conDoctor(), 'app'],
  ['version', 'version', 'Wersja WinSwift Studio i Swifta.', 'The WinSwift Studio and Swift versions.', () => conVersion(), 'app'],
];

/** "open <file name>" in the UI language: the words in <…> and […] are translated */
const conUsage = u => u.replace(/<([a-z ]+)>|\[([a-z ]+)\]/g, (m, a, b) => (a ? '<' + tr(a) + '>' : '[' + tr(b) + ']'));

function conFind(line) {
  const words = line.trim().split(/\s+/);
  // the longest name that matches the start: "swift package" before "swift"
  return CON_COMMANDS.filter(c => { const n = c[0].split(' '); return n.every((w, i) => words[i] === w); })
    .sort((a, b) => b[0].length - a[0].length)[0] || null;
}

async function consoleCommand(raw) {
  const line = raw.trim();
  conOut(`$ ${line}`, 'c-in');
  if (!line) return;
  if (CON.history[CON.history.length - 1] !== line) CON.history.push(line);
  if (CON.history.length > 200) CON.history.shift();
  CON.at = -1;
  const args = conArgs(line);
  const cmd = conFind(line);
  if (!cmd) {
    conErr(L(`Nieznane polecenie: ${args[0]}. Wpisz help, żeby zobaczyć listę.`, `Unknown command: ${args[0]}. Type help to see the list.`));
    return;
  }
  if (cmd[5] === 'lldb') {
    conErr(L('Polecenia LLDB działają, gdy program stoi na breakpoincie (Product ▸ Run, kliknij numer wiersza, żeby dodać breakpoint).',
      'LLDB commands work while the program is paused at a breakpoint (Product ▸ Run; click a line number to add a breakpoint).'));
    return;
  }
  try { await cmd[4](args, line); } catch (e) { conErr(String(e?.message || e)); }
}

// the first sentence for the list: a full stop after a real word and before a capital — not "z. B.", "e.g.", "p. ex."
const conFirstSentence = text => {
  const m = /^[\s\S]*?\p{L}{3,}\)?\.(?=\s+\p{Lu})/u.exec(text);
  return m ? m[0] : text;
};

function conHelp(topic) {
  if (topic) {
    const c = CON_COMMANDS.find(x => x[0] === topic) || conFind(topic);
    if (!c) { conErr(L(`Nie ma polecenia ${topic}.`, `There is no ${topic} command.`)); return; }
    conOut(`${conUsage(c[1])}\n    ${L(c[2], c[3])}`);
    return;
  }
  const groups = [['swift', L('Swift — te same nazwy co w terminalu', 'Swift — the same names as in a terminal')],
    ['xcode', L('Xcode — menu Product', 'Xcode — the Product menu')],
    ['lldb', L('LLDB — gdy program stoi na breakpoincie', 'LLDB — while the program is paused at a breakpoint')],
    ['app', 'WinSwift Studio']];
  const lines = [L('Polecenia konsoli (help <polecenie> — szczegóły, Tab — uzupełnia nazwę, ↑ ↓ — historia):', 'Console commands (help <command> — details, Tab — completes a name, ↑ ↓ — history):')];
  for (const [g, title] of groups) {
    lines.push('', title);
    for (const c of CON_COMMANDS.filter(x => x[5] === g)) {
      const text = conFirstSentence(L(c[2], c[3]));
      const use = conUsage(c[1]);
      // a long usage gets its own line, so the descriptions stay in one column
      lines.push(use.length < 34 ? `  ${use.padEnd(34)} ${text}` : `  ${use}\n  ${''.padEnd(34)} ${text}`);
    }
  }
  lines.push('', L('Gdy program działa, to pole przekazuje tekst do niego (stdin), a Ctrl+D kończy wejście.', 'While a program runs, this field sends text to it (stdin); Ctrl+D ends the input.'));
  conOut(lines.join('\n'));
}

function conIssueList(kind) {
  const all = [...allIssues()].sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1) || String(a.file).localeCompare(String(b.file)) || a.line - b.line);
  return kind === 'errors' ? all.filter(i => i.severity === 'error') : kind === 'warnings' ? all.filter(i => i.severity !== 'error') : all;
}

function conIssues(kind) {
  const list = conIssueList(kind);
  CON.issues = list;
  if (!list.length) { conOut(L('Brak problemów.', 'No issues.')); return; }
  conOut(list.map((i, n) => `${String(n + 1).padStart(3)}. ${i.severity === 'error' ? '✖' : '⚠'} ${basename(i.file || '')}:${i.line}:${i.col || 1}  ${i.message}`).join('\n')
    + '\n' + L('fix <numer> otwiera podgląd poprawki.', 'fix <number> opens the fix preview.'));
}

async function conFix(n) {
  const list = CON.issues || conIssueList();
  const i = list[(parseInt(n, 10) || 0) - 1];
  if (!i) { conErr(L('Podaj numer z listy: najpierw wpisz issues, potem np. fix 1.', 'Give a number from the list: type issues first, then e.g. fix 1.')); return; }
  if (!i.file) { conErr(L('Ten problem nie dotyczy konkretnego pliku.', 'This issue is not about a particular file.')); return; }
  conOut(L(`Otwieram poprawkę: ${basename(i.file)}:${i.line} — ${i.message}`, `Opening the fix: ${basename(i.file)}:${i.line} — ${i.message}`));
  await showFixesFor(i);
}

async function projectFileList() {
  if (!S.root) return [];
  return (await api.projectFiles(S.root)).map(p => ({ path: p, rel: p.slice(S.root.length + 1) }));
}

async function conLs(filter) {
  if (!needProject()) return;
  const f = filter.toLowerCase();
  const files = (await projectFileList()).filter(x => !f || x.rel.toLowerCase().includes(f));
  conOut(files.map(x => x.rel).join('\n') || L('Nic nie pasuje.', 'Nothing matches.'));
}

async function conOpen(name) {
  if (!needProject()) return;
  if (!name) { conErr(L('Podaj nazwę pliku, np. open main.swift.', 'Give a file name, e.g. open main.swift.')); return; }
  const q = name.toLowerCase();
  const files = await projectFileList();
  const exact = files.filter(x => basename(x.path).toLowerCase() === q || x.rel.toLowerCase() === q);
  const hits = exact.length ? exact : files.filter(x => x.rel.toLowerCase().includes(q));
  if (!hits.length) { conErr(L(`Nie ma pliku pasującego do „${name}”.`, `No file matches “${name}”.`)); return; }
  if (hits.length > 1 && !exact.length) { conOut(L('Pasuje kilka plików — podaj dokładniej:', 'Several files match — be more specific:') + '\n' + hits.slice(0, 20).map(x => '  ' + x.rel).join('\n')); return; }
  await openFile(hits[0].path, { focus: true });
  conOut(L(`Otwarto ${hits[0].rel}`, `Opened ${hits[0].rel}`));
}

function conLang(code) {
  const cur = UI_LANGS.find(l => l[0] === I18N.lang);
  if (!code) {
    conOut(L(`Język: ${cur[1]} (${cur[0]}). Dostępne: `, `Language: ${cur[1]} (${cur[0]}). Available: `) + UI_LANGS.map(l => `${l[0]} — ${l[1]}`).join(', ') + ', auto');
    return;
  }
  const c = code.toLowerCase();
  if (c !== 'auto' && !UI_LANGS.some(l => l[0] === c)) { conErr(L(`Nieznany język: ${code}.`, `Unknown language: ${code}.`)); return; }
  changeUiLanguage(c);
}

async function conVersion() {
  const v = await api.version();
  const tc = await api.toolchain();
  conOut(`WinSwift Studio ${v}\n${tc.found ? `Swift ${tc.version || '?'} — ${tc.path}` : L('Swift nie jest zainstalowany.', 'Swift is not installed.')}`);
}

async function conPackage(a) {
  const sub = a[2];
  if (!sub) { conHelp('swift package'); return; }
  if (sub === 'clean') { if (needProject()) { await cleanAction(); conOut(L('Wyczyszczono folder build.', 'Build folder cleaned.')); } return; }
  // an app project keeps its packages in the project, not in Package.swift: the File ▸ Packages commands
  if (!S.isPackage && ['resolve', 'update', 'reset'].includes(sub)) { if (needProject()) packagesCommand(sub); return; }
  conSwift(a);
}

async function conSwift(a) {
  if (CON.busy) { conErr(L('Poprzednie polecenie jeszcze działa — wpisz stop albo naciśnij Ctrl+C.', 'The previous command is still running — type stop or press Ctrl+C.')); return; }
  if ((a[1] === 'build' || a[1] === 'run' || a[1] === 'test') && !S.isPackage && S.root) {
    conErr(L(`To nie jest pakiet Swift (brak Package.swift). Użyj ${a[1] === 'test' ? 'pakietu Swift do testów' : a[1]} — to samo co Ctrl+${a[1] === 'run' ? 'R' : 'B'}.`,
      `This is not a Swift package (no Package.swift). Use ${a[1] === 'test' ? 'a Swift package for tests' : a[1]} — same as Ctrl+${a[1] === 'run' ? 'R' : 'B'}.`));
    return;
  }
  const r = await api.consoleExec(S.root, a[0], a.slice(1));
  if (!r.ok) {
    conErr(r.error === 'notfound' ? L(`Nie znaleziono ${a[0]}.exe — zainstaluj Swift (Settings ▸ Locations).`, `${a[0]}.exe was not found — install Swift (Settings ▸ Locations).`)
      : r.error === 'busy' ? L('Poprzednie polecenie jeszcze działa.', 'The previous command is still running.')
        : r.error);
    return;
  }
  CON.busy = true;
  conUpdateMode();
}

async function conStop() {
  if (CON.busy) { await api.consoleKill(); return; }
  if (S.building || S.running) { await stopAction(); return; }
  conOut(L('Nic nie działa.', 'Nothing is running.'));
}

api.on('console:event', e => {
  if (e.text) consoleWrite(e.text, e.err ? 'c-err' : '');
  if (e.done) {
    CON.busy = false;
    conOut(e.code === 0 ? L('Zakończono.', 'Done.') : L(`Zakończono z kodem ${e.code}.`, `Exited with code ${e.code}.`), e.code === 0 ? 'c-sys' : 'c-err');
    conUpdateMode();
  }
});

// ------------------------------------------------------------------ the field

function conMode() { return typeof DBG !== 'undefined' && DBG.paused ? 'lldb' : S.running ? 'stdin' : 'cmd'; }

function conUpdateMode() {
  const input = $('#console-in');
  const mode = conMode();
  $('#console-in-row').dataset.mode = mode;
  document.querySelector('#console-in-row .console-prompt').textContent = mode === 'lldb' ? '(lldb)' : mode === 'stdin' ? '›' : '$';
  input.placeholder = mode === 'lldb' ? L('po zmienna, p wyrażenie, bt, frame variable… (help — lista)', 'po variable, p expression, bt, frame variable… (help — list)')
    : mode === 'stdin' ? L('Wpisz dane dla działającego programu i naciśnij Enter', 'Type input for the running program and press Enter')
      : CON.busy ? L('Polecenie działa… (stop albo Ctrl+C przerywa)', 'A command is running… (stop or Ctrl+C ends it)')
        : L('Wpisz polecenie, np. swift build, issues, open main.swift — help pokazuje wszystkie', 'Type a command, e.g. swift build, issues, open main.swift — help lists them all');
}

new MutationObserver(conUpdateMode).observe(appEl, { attributes: true, attributeFilter: ['class'] });
conUpdateMode();

$('#console-in').addEventListener('keydown', e => {
  const input = e.target;
  const mode = conMode();
  if (mode === 'stdin') return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    if (!CON.history.length) return;
    e.preventDefault();
    if (CON.at === -1) { if (e.key === 'ArrowDown') return; CON.draft = input.value; CON.at = CON.history.length; }
    CON.at += e.key === 'ArrowUp' ? -1 : 1;
    if (CON.at < 0) CON.at = 0;
    if (CON.at >= CON.history.length) { CON.at = -1; input.value = CON.draft; return; }
    input.value = CON.history[CON.at];
    input.setSelectionRange(input.value.length, input.value.length);
  } else if (e.key === 'Tab' && mode === 'cmd') {
    e.preventDefault();
    const v = input.value.replace(/^\s+/, '');
    const names = [...new Set(CON_COMMANDS.filter(c => c[4]).map(c => c[0]))].filter(n => n.startsWith(v) && n !== v);
    if (names.length === 1) input.value = names[0] + ' ';
    else if (names.length > 1) {
      let common = names[0];
      for (const n of names) while (!n.startsWith(common)) common = common.slice(0, -1);
      if (common.length > v.length) input.value = common;
      else conOut(names.join('   '));
    }
  } else if (e.key === 'c' && e.ctrlKey && CON.busy && !input.value.slice(input.selectionStart, input.selectionEnd)) {
    e.preventDefault();
    api.consoleKill();
    conOut('^C', 'c-in');
  } else if (e.key === 'Enter' && mode === 'lldb') {
    const v = input.value.trim();
    if (v && CON.history[CON.history.length - 1] !== v) CON.history.push(v);
    CON.at = -1;
    if (v === 'help' || v === '?') { e.preventDefault(); e.stopImmediatePropagation(); input.value = ''; conHelp(''); }
  }
}, true);
