'use strict';
// Code completion you can find on your own: a one-time tip in the first Swift file, Help ▸ Code Completion with an example,
// and a status next to the jump bar that says when completions are limited, why, and how to get them back.

/** The current shortcut of a menu command ("Ctrl+Space"), following the user's own key bindings; null when it has none. */
function shortcutOf(id) {
  for (const m of MENU_NAMES) {
    let found = null;
    const walk = list => list.forEach(it => { if (found) return; if (it.submenu) walk(it.submenu); else if (it.id === id) found = it; });
    walk(menuTemplate(m));
    if (found) return found.accel ? accelKey(found.accel) : null;
  }
  return null;
}
const completionKey = () => shortcutOf('completions') || L('Editor ▸ Show Completions', 'Editor ▸ Show Completions');
const paramKey = () => shortcutOf('param-hints') || L('Editor ▸ Show Parameter Hints', 'Editor ▸ Show Parameter Hints');

/** What completion can do for this document right now.
 *  level: 'full' (SourceKit), 'limited' (local snippets only), 'none' (not a Swift file). `auto` says whether the list opens by itself. */
function suggestStatus(doc = activeDoc()) {
  const auto = setting('suggest') !== false;
  if (!doc || doc.kind !== 'file' || !/\.swift$/i.test(doc.path)) return { level: 'none', auto };
  if (window.swiftLspActive?.(doc.model) && lspWants(doc)) {
    return { level: 'full', auto, title: L('Pełne podpowiedzi (SourceKit)', 'Full completions (SourceKit)'),
      reason: L('SourceKit zna typy, metody i parametry całego projektu.', 'SourceKit knows the types, methods and parameters of the whole project.') };
  }
  const limited = (reason, fixLabel, fix) => ({ level: 'limited', auto, title: L('Ograniczone podpowiedzi: tylko lokalne snippety', 'Limited completions: local snippets only'), reason, fixLabel, fix });
  const rootDir = S.root ? norm(S.root).replace(/[\\/]+$/, '') : null, docPath = norm(doc.path);
  if (!rootDir || !(docPath.startsWith(rootDir + '\\') || docPath.startsWith(rootDir + '/'))) {
    return limited(L('Plik jest otwarty bez swojego projektu, a SourceKit pracuje tylko w folderze projektu.', 'The file is open without its project, and SourceKit only works inside a project folder.'),
      L('Otwórz folder projektu…', 'Open the Project Folder…'), () => runCommand('open'));
  }
  if (LSP.starting) {
    return limited(L('SourceKit właśnie się uruchamia i indeksuje projekt. Pełne podpowiedzi włączą się same za kilka sekund.', 'SourceKit is starting and indexing the project. Full completions turn on by themselves in a few seconds.'));
  }
  if (LSP.lastError && /not found/i.test(LSP.lastError)) {
    return limited(L('Nie znaleziono SourceKit-LSP — jest częścią Swift toolchain, którego nie wykryto.', 'SourceKit-LSP was not found — it comes with the Swift toolchain, which was not detected.'),
      L('Zainstaluj Swift…', 'Install Swift…'), () => runCommand('install-swift'));
  }
  return limited(LSP.lastError ? L(`SourceKit nie uruchomił się: ${LSP.lastError}.`, `SourceKit did not start: ${LSP.lastError}.`) : L('SourceKit został zatrzymany.', 'SourceKit stopped.'),
    L('Uruchom SourceKit ponownie', 'Restart SourceKit'), () => restartSourceKit());
}

async function restartSourceKit() {
  if (!S.root) return;
  toast(L('Uruchamiam SourceKit…', 'Starting SourceKit…'));
  await lspStartProject(S.root);
  renderSuggestState();
  if (LSP.active) toast(L('SourceKit działa — pełne podpowiedzi są z powrotem', 'SourceKit is running — full completions are back'), 3500);
  if ($('#suggest-help').classList.contains('show')) renderSuggestHelp();
}

/** The small status button at the right of the jump bar. */
function renderSuggestState() {
  const b = $('#jb-suggest');
  if (!b) return;
  const st = suggestStatus();
  b.hidden = st.level === 'none';
  if (st.level === 'none') return;
  b.className = 'jb-suggest ' + st.level + (st.auto ? '' : ' manual');
  const label = st.level === 'full' ? L('Podpowiedzi: SourceKit', 'Completions: SourceKit') : L('Podpowiedzi: ograniczone', 'Completions: limited');
  b.innerHTML = `<span class="dot"></span>${esc(label)}${st.auto ? '' : ` <span class="sub">(${esc(L('ręcznie', 'manual'))})</span>`}`;
  if (!$('#suggest-tip').hidden) renderSuggestTip();
  b.title = [st.title, st.reason, st.auto ? L(`Lista pojawia się sama podczas pisania. ${completionKey()} otwiera ją ręcznie.`, `The list appears while you type. ${completionKey()} opens it by hand.`)
    : L(`Automatyczne podpowiedzi są wyłączone — ${completionKey()} otwiera listę.`, `Automatic completions are off — ${completionKey()} opens the list.`), L('Kliknij po szczegóły i przykład.', 'Click for details and an example.')].filter(Boolean).join('\n');
}

// ------------------------------------------------------------------ the one-time tip

function maybeShowSuggestTip() {
  if (setting('seenSuggestTip') || overlayOpen() || !editor.hasTextFocus()) return;
  if (suggestStatus().level === 'none') return;
  setSetting('seenSuggestTip', true);
  const tip = $('#suggest-tip');
  renderSuggestTip();
  tip.hidden = false;
  clearTimeout(tip.timer);
  const hideLater = () => { tip.timer = setTimeout(() => { if (!tip.matches(':hover')) tip.hidden = true; else hideLater(); }, 15000); };
  hideLater();
  tip.onclick = e => {
    const a = e.target.closest('[data-tip]')?.dataset.tip;
    if (!a) return;
    tip.hidden = true;
    if (a === 'fix') suggestStatus().fix?.();
    if (a === 'example') showSuggestHelp();
    if (a === 'ok') editor.focus();
  };
}

/** The tip's text follows SourceKit: a "still starting" warning goes away once full completions are there. */
function renderSuggestTip() {
  const tip = $('#suggest-tip');
  const st = suggestStatus();
  if (st.level === 'none') return;
  const keys = `<kbd>${esc(completionKey())}</kbd>`;
  let html = `<div class="tip-title">${esc(L('Podpowiedzi kodu', 'Code completion'))}</div><div>`;
  html += st.auto ? L(`Pisz dalej — lista podpowiedzi pojawi się sama, także po wpisaniu „.”. ${keys} otwiera ją w dowolnej chwili, <kbd>${esc(paramKey())}</kbd> pokazuje parametry funkcji.`,
    `Keep typing — the completion list appears by itself, also after “.”. ${keys} opens it any time, <kbd>${esc(paramKey())}</kbd> shows a function’s parameters.`)
    : L(`Automatyczne podpowiedzi są wyłączone — ${keys} otwiera listę. Włączysz je w Settings ▸ Text Editing.`, `Automatic completions are off — ${keys} opens the list. Turn them on in Settings ▸ Text Editing.`);
  html += '</div>';
  if (st.level === 'limited') html += `<div class="tip-warn">${esc(st.title)}. ${esc(st.reason)}</div>`;
  else html += `<div class="tip-ok">${esc(st.title)}.</div>`;
  html += `<div class="tip-buttons">${st.fix ? `<button class="btn small" data-tip="fix">${esc(st.fixLabel)}</button>` : ''}<button class="btn small" data-tip="example">${esc(L('Przykład…', 'Example…'))}</button><button class="btn small primary" data-tip="ok">OK</button></div>`;
  tip.innerHTML = html;
}
// ------------------------------------------------------------------ Help ▸ Code Completion

const SUGGEST_EXAMPLE = `let name = "Swift"
let loud = name.uppercased()
print(loud, terminator: "\\n")`;

function renderSuggestHelp() {
  const st = suggestStatus();
  $('#sh-title').textContent = L('Podpowiedzi kodu — jak z nich korzystać', 'Code completion — how to use it');
  const status = $('#sh-status');
  status.className = 'sh-status ' + (st.level === 'none' ? 'info' : st.level);
  if (st.level === 'none') status.innerHTML = esc(L('Otwórz plik .swift, żeby zobaczyć stan podpowiedzi.', 'Open a .swift file to see the completion status.'));
  else status.innerHTML = `<b>${esc(st.title)}</b><div>${esc(st.reason || '')}</div>`
    + (st.fix ? `<button class="btn small" id="sh-fix">${esc(st.fixLabel)}</button>` : '')
    + (st.level === 'limited' ? `<div class="sub">${esc(L('Do tego czasu działają lokalne snippety (if, for, func, struct, widoki SwiftUI) i słowa kluczowe — bez typów i podpowiedzi parametrów.', 'Meanwhile local snippets (if, for, func, struct, SwiftUI views) and keywords still work — without types and parameter hints.'))}</div>` : '');
  const fix = $('#sh-fix');
  if (fix) fix.onclick = () => { hideOverlay('suggest-help'); st.fix(); };
  $('#sh-intro').innerHTML = L(`Lista podpowiedzi otwiera się sama, gdy piszesz nazwę albo stawiasz kropkę. <kbd>${esc(completionKey())}</kbd> otwiera ją ręcznie, <kbd>${esc(paramKey())}</kbd> pokazuje parametry wywoływanej funkcji. Tab albo Enter wstawia wybraną pozycję, Esc zamyka listę.`,
    `The completion list opens by itself while you type a name or a dot. <kbd>${esc(completionKey())}</kbd> opens it by hand, <kbd>${esc(paramKey())}</kbd> shows the parameters of the function you call. Tab or Enter inserts the selected item, Esc closes the list.`);
  $('#sh-example').textContent = SUGGEST_EXAMPLE;
  $('#sh-steps').innerHTML = [
    L('Wklej przykład do funkcji albo do <code>main.swift</code>.', 'Paste the example into a function or into <code>main.swift</code>.'),
    L('Usuń <code>uppercased()</code> i wpisz kropkę po <code>name</code> — zobaczysz metody typu <code>String</code>.', 'Delete <code>uppercased()</code> and type the dot after <code>name</code> — you see the methods of <code>String</code>.'),
    L(`Postaw kursor w nawiasie po <code>print</code> i naciśnij <kbd>${esc(paramKey())}</kbd> — zobaczysz parametry <code>items</code>, <code>separator</code>, <code>terminator</code>.`, `Put the cursor inside the parentheses after <code>print</code> and press <kbd>${esc(paramKey())}</kbd> — you see the parameters <code>items</code>, <code>separator</code>, <code>terminator</code>.`),
  ].map(s => `<li>${s}</li>`).join('');
  $('#sh-settings').innerHTML = setting('suggest') === false
    ? L('Automatyczne podpowiedzi są teraz <b>wyłączone</b> — lista pojawia się tylko po skrócie. Włączysz je w Settings ▸ Text Editing ▸ Code Completion.', 'Automatic completions are now <b>off</b> — the list appears only with the shortcut. Turn them on in Settings ▸ Text Editing ▸ Code Completion.')
    : L('Automatyczne podpowiedzi są <b>włączone</b>. Wyłączysz je w Settings ▸ Text Editing ▸ Code Completion — skrót nadal będzie działał.', 'Automatic completions are <b>on</b>. Turn them off in Settings ▸ Text Editing ▸ Code Completion — the shortcut keeps working.');
}

function showSuggestHelp() {
  if (overlayOpen() && !$('#suggest-help').classList.contains('show')) return;
  renderSuggestHelp();
  showOverlay('suggest-help');
  $('#sh-close').focus();
}

$('#sh-copy').textContent = L('Kopiuj przykład', 'Copy Example');
$('#sh-open-settings').textContent = L('Ustawienia…', 'Settings…');
$('#sh-close').textContent = L('Zamknij', 'Close');
$('#sh-try').textContent = L('Wypróbuj teraz', 'Try It Now');
$('#sh-close').onclick = () => hideOverlay('suggest-help');
$('#sh-copy').onclick = async () => {
  try { await navigator.clipboard.writeText(SUGGEST_EXAMPLE); toast(L('Przykład skopiowany — wklej go w pliku Swift', 'Example copied — paste it into a Swift file')); } catch { toast(L('Nie udało się skopiować', 'Could not copy')); }
};
$('#sh-open-settings').onclick = () => { hideOverlay('suggest-help'); showSettings('text'); };
$('#sh-try').onclick = () => {
  hideOverlay('suggest-help');
  if (!editor.getModel() || activeDoc()?.kind !== 'file') { toast(L('Otwórz plik Swift, żeby wypróbować podpowiedzi', 'Open a Swift file to try completions')); return; }
  editor.focus();
  editor.trigger('help', 'editor.action.triggerSuggest', {});
};
$('#jb-suggest').onclick = () => showSuggestHelp();

/** Like Xcode's Quick Help line under the list: the selected completion's documentation shows without asking.
 *  Ctrl+Space in the open list (or "Read More") hides or shows it again, and the choice is remembered. */
function initSuggestDocs() {
  try {
    const { StandaloneServices } = require('vs/editor/standalone/browser/standaloneServices');
    const { IStorageService } = require('vs/platform/storage/common/storage');
    const storage = StandaloneServices.get(IStorageService);
    const KEY = 'expandSuggestionDocs', PROFILE = 0, USER = 0;
    storage.store(KEY, setting('suggestDocs') !== false, PROFILE, USER);
    storage.onDidChangeValue(PROFILE, KEY, { add() {} })(() => {
      const on = storage.getBoolean(KEY, PROFILE, true);
      if ((setting('suggestDocs') !== false) !== on) setSetting('suggestDocs', on);
    });
  } catch (e) { console.warn('completion docs default not set', e); }
}

/** While the completion list is open the code is half-typed: "has no member 'gr'" banners would only sit between the cursor
 *  and the inline preview, so they wait until the list closes (the red underline stays). */
function initSuggestQuietIssues() {
  try {
    const widget = editor.getContribution('editor.contrib.suggestController')?.widget?.value;
    const host = $('#editor');   // not the .monaco-editor node: Monaco rewrites its class list on focus changes
    widget?.onDidShow(() => host.classList.add('suggest-open'));
    widget?.onDidHide(() => host.classList.remove('suggest-open'));
  } catch (e) { console.warn('completion list events unavailable', e); }
}

function initSuggestHelp() {
  initSuggestDocs();
  initSuggestQuietIssues();
  editor.onDidFocusEditorText(() => setTimeout(maybeShowSuggestTip, 400));
  renderSuggestState();
}
