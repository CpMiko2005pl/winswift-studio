'use strict';
// Fix one issue: ask SourceKit for the quick fixes of exactly that diagnostic, show what would change,
// apply it as a normal undoable edit, point at the result and only call the issue fixed once a fresh check agrees.
// Works offline: SourceKit-LSP runs locally, no account or API key.

const FIX = {
  session: 0,          // bumps whenever the sheet closes or starts over: late answers are dropped
  sheet: null,         // the fix being previewed: { issue, doc, anchor, result, selected, stale, diffs, listeners }
  result: null,        // the last applied fix: { changes, verify, undone… }
  avail: new Map(),    // issue signature -> { state, count, title } for the Issue navigator
};

// ------------------------------------------------------------------ text helpers (no editor state)

/** Line starts/ends of a text, with \r\n, \r and \n all counted as line breaks (as LSP and Monaco do). */
function lineTable(text) {
  const starts = [0], ends = [];
  const re = /\r\n|\r|\n/g;
  let m;
  while ((m = re.exec(text))) { ends.push(m.index); starts.push(m.index + m[0].length); }
  ends.push(text.length);
  return { starts, ends };
}

/** Offset of an LSP position in the text of `table`; null when the line does not exist. Past the line's end means its end (LSP rule). */
function lspOffset(table, pos) {
  if (!pos || !Number.isInteger(pos.line) || !Number.isInteger(pos.character) || pos.line < 0 || pos.character < 0) return null;
  if (pos.line >= table.starts.length) return null;
  return Math.min(table.starts[pos.line] + pos.character, table.ends[pos.line]);
}

/** Common prefix and suffix of two strings, never splitting a surrogate pair or a \r\n. */
function commonEnds(a, b) {
  const max = Math.min(a.length, b.length);
  let p = 0;
  while (p < max && a[p] === b[p]) p++;
  let s = 0;
  while (s < max - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const splits = (str, i) => i > 0 && i < str.length && ((str.charCodeAt(i - 1) >= 0xD800 && str.charCodeAt(i - 1) <= 0xDBFF) || (str[i - 1] === '\r' && str[i] === '\n'));
  while (p > 0 && (splits(a, p) || splits(b, p))) p--;
  while (s > 0 && (splits(a, a.length - s) || splits(b, b.length - s))) s--;
  return { p, s };
}

/** The smallest edit with the same result: "let value = load()" → "let value = try load()" becomes "insert `try `". */
function minimalEdit(start, end, oldText, newText) {
  const { p, s } = commonEnds(oldText, newText);
  return { start: start + p, end: end - s, oldText: oldText.slice(p, oldText.length - s), text: newText.slice(p, newText.length - s) };
}

/** SourceKit capitalizes messages, swiftc does not; trailing punctuation differs too. */
const fixMessageKey = m => String(m || '').trim().replace(/^./, c => c.toLowerCase()).replace(/[.\s]+$/, '');

/** The diagnostic in `list` that is this issue: same message, closest to where the issue sits now (within two lines). */
function matchDiagnostic(issue, list, where) {
  const line = where ? where.line : issue.line - 1;
  const col = where ? where.character : Math.max(0, (issue.col || 1) - 1);
  const want = fixMessageKey(issue.message);
  let best = null, bestScore = Infinity;
  for (const d of list || []) {
    if (!d?.range?.start || fixMessageKey(d.message) !== want) continue;
    const dl = Math.abs(d.range.start.line - line);
    if (dl > 2) continue;
    const score = dl * 10000 + Math.abs(d.range.start.character - col);
    if (score < bestScore) { best = d; bestScore = score; }
  }
  return best;
}

/** Quick fixes that belong to this diagnostic (refactorings and fixes for other diagnostics are left out). */
function fixActionsFor(diag, actions) {
  const same = d => d?.range?.start && fixMessageKey(d.message) === fixMessageKey(diag.message)
    && d.range.start.line === diag.range.start.line && d.range.start.character === diag.range.start.character;
  const seen = new Set();
  const out = [];
  for (const a of actions || []) {
    if (!a || !a.edit || typeof a.title !== 'string') continue;
    if (!/^quickfix(\.|$)/.test(a.kind || 'quickfix')) continue;
    if (a.diagnostics?.length && !a.diagnostics.some(same)) continue;
    const key = a.title + '\u0000' + JSON.stringify(a.edit);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out;
}

const fixShown = s => {
  const lines = String(s).split(/\r\n|\r|\n/).map(l => l.trim()).filter(Boolean);
  let t = lines[0] || String(s).trim() || String(s);
  if (lines.length > 1) t += ' …';
  return t.length > 60 ? t.slice(0, 57) + '…' : t;
};

/** "Dodano `try`", "Usunięto `var`", "Zamieniono `var` na `let`" — as HTML (code) or plain text (backticks). */
function changePhrase(c, html = true) {
  const q = s => (html ? `<code>${esc(fixShown(s))}</code>` : '`' + fixShown(s) + '`');
  if (!c.oldText) return L(`Dodano ${q(c.text)}`, `Added ${q(c.text)}`);
  if (!c.text) return L(`Usunięto ${q(c.oldText)}`, `Removed ${q(c.oldText)}`);
  return L(`Zamieniono ${q(c.oldText)} na ${q(c.text)}`, `Replaced ${q(c.oldText)} with ${q(c.text)}`);
}
const changePlace = (c, html = true) => {
  const name = html ? esc(c.name) : c.name;
  return L(`w ${name}, wiersz ${c.line}`, `in ${name}, line ${c.line}`);
};
/** Future tense for the preview: "Doda `try` w main.swift, wiersz 8". */
function previewPhrase(c) {
  const q = s => `<code>${esc(fixShown(s))}</code>`;
  const what = !c.oldText ? L(`Doda ${q(c.text)}`, `Adds ${q(c.text)}`)
    : !c.text ? L(`Usunie ${q(c.oldText)}`, `Removes ${q(c.oldText)}`)
      : L(`Zamieni ${q(c.oldText)} na ${q(c.text)}`, `Replaces ${q(c.oldText)} with ${q(c.text)}`);
  return `${what} ${changePlace(c)}`;
}

// ------------------------------------------------------------------ plan → apply (the only path that changes text)

// inside the open project folder (Windows paths use \, Linux and macOS /)
const insideProject = file => { if (!S.root) return false; const r = norm(S.root).replace(/[\\/]+$/, ''), f = norm(file); return f.startsWith(r + '\\') || f.startsWith(r + '/'); };

/** Checks a WorkspaceEdit against the editor's buffers and changes nothing.
 *  → { ok: true, files: [{ doc, name, versionId, edits: [{ start, end, oldText, text, line }] }] } or { ok: false, reason } */
async function planWorkspaceEdit(edit) {
  const fail = reason => ({ ok: false, reason });
  if (!edit || typeof edit !== 'object') return fail(L('Poprawka jest pusta', 'The fix is empty'));
  const perFile = new Map();
  const add = (uri, edits, version) => {
    const cur = perFile.get(uri) || { edits: [], version: null };
    cur.edits.push(...(edits || []));
    if (version != null) cur.version = version;
    perFile.set(uri, cur);
  };
  for (const [uri, edits] of Object.entries(edit.changes || {})) add(uri, edits, null);
  for (const dc of edit.documentChanges || []) {
    if (!dc || !dc.textDocument) return fail(L('Poprawka tworzy, zmienia nazwę lub usuwa pliki — WinSwift Studio tego nie robi automatycznie', 'The fix creates, renames or deletes files, which WinSwift Studio does not do automatically'));
    add(dc.textDocument.uri, dc.edits, dc.textDocument.version);
  }
  if (!perFile.size) return fail(L('Poprawka nic nie zmienia', 'The fix changes nothing'));
  const files = [];
  for (const [uri, { edits, version }] of perFile) {
    const file = /^file:/i.test(uri) ? uriToPath(uri) : null;
    const name = file ? basename(file) : String(uri);
    if (!file) return fail(L(`${name} nie jest plikiem na dysku`, `${name} is not a file on disk`));
    if (!insideProject(file)) return fail(L(`${name} leży poza otwartym projektem`, `${name} is outside the open project`));
    const doc = await ensureDoc(file);
    if (!doc || doc.kind !== 'file' || doc.model.isDisposed()) return fail(L(`Nie można otworzyć ${name} do edycji`, `${name} cannot be opened for editing`));
    // the text SourceKit computed the fix for must be the text in the editor right now
    const entry = LSP.opened.get(fileUri(doc.path));
    let base;
    if (entry) {
      if (entry.dirty || entry.sent !== sourceKitText(doc) || (version != null && version !== entry.version)) {
        return fail(L(`${name} zmienił się, odkąd SourceKit przygotował poprawkę`, `${name} changed after SourceKit prepared the fix`));
      }
      base = entry.sent;
    } else {
      let disk;
      try { disk = await api.read(doc.path); } catch { return fail(L(`Nie można odczytać ${name}`, `${name} cannot be read`)); }
      if (doc.model.isDisposed()) return fail(L(`${name} został zamknięty`, `${name} was closed`));
      if (disk.binary || disk.content !== doc.model.getValue()) {
        return fail(L(`${name} ma niezapisane zmiany, których SourceKit nie widział — zapisz plik i spróbuj ponownie`, `${name} has unsaved changes SourceKit has not seen — save it and try again`));
      }
      base = disk.content;
    }
    const model = doc.model;
    const buffer = model.getValue();
    const table = lineTable(base);
    const eol = model.getEOL();
    const out = [];
    for (const e of edits) {
      const s = lspOffset(table, e?.range?.start), t = lspOffset(table, e?.range?.end);
      if (s == null || t == null || t < s || t > buffer.length) return fail(L(`Poprawka wskazuje miejsce, którego nie ma w ${name}`, `The fix points outside ${name}`));
      // the build rewrites @Model for Windows: SourceKit's copy differs there, and such an edit is not safe to map back
      if (base.slice(s, t) !== buffer.slice(s, t)) return fail(L(`Poprawka dotyczy kodu, który WinSwift Studio przepisuje dla Windows (${name})`, `The fix touches code WinSwift Studio rewrites for Windows (${name})`));
      const text = String(e.newText ?? '').replace(/\r\n|\r|\n/g, eol);
      out.push(minimalEdit(s, t, buffer.slice(s, t), text));
    }
    const real = out.filter(e => e.start !== e.end || e.text).sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < real.length; i++) {
      if (real[i].start < real[i - 1].end || (real[i].start === real[i - 1].start && real[i].start === real[i].end && real[i - 1].start === real[i - 1].end)) {
        return fail(L(`Zmiany w ${name} nachodzą na siebie`, `The changes in ${name} overlap`));
      }
    }
    for (const e of real) e.line = model.getPositionAt(e.start).lineNumber;
    if (real.length) files.push({ doc, name, versionId: model.getVersionId(), edits: real });
  }
  if (!files.length) return fail(L('Poprawka nic nie zmienia', 'The fix changes nothing'));
  return { ok: true, files };
}

/** Has any file of the plan changed since it was made? */
const planStale = plan => plan.files.some(f => f.doc.model.isDisposed() || f.doc.model.getVersionId() !== f.versionId);

/** Applies a plan: all files or none, each file one undo step (Ctrl+Z works as for typing), nothing saved.
 *  → { ok, changes: [{ doc, name, decoration, text, oldText, line }] } with each change tracked by a decoration. */
function applyEditPlan(plan) {
  for (const f of plan.files) {
    if (f.doc.model.isDisposed()) return { ok: false, stale: true, reason: L(`${f.name} został zamknięty`, `${f.name} was closed`) };
    if (f.doc.model.getVersionId() !== f.versionId) return { ok: false, stale: true, reason: L(`${f.name} zmienił się po przygotowaniu poprawki`, `${f.name} changed after the fix was prepared`) };
  }
  const changes = [];
  for (const f of plan.files) {
    const ranges = editOffsets(f.doc.model, f.edits);
    f.edits.forEach((e, i) => changes.push({ doc: f.doc, name: f.name, decoration: ranges[i].decoration, text: e.text, oldText: e.oldText, line: ranges[i].range.startLineNumber }));
  }
  return { ok: true, changes };
}

/** One undo step on `model`: edits are { start, end, text } offsets in the current text, sorted and not overlapping.
 *  Returns where each new text sits afterwards, tracked by a decoration that does not grow when typing next to it. */
function editOffsets(model, edits) {
  const Range = monaco.Range;
  const ops = edits.map(e => ({ range: Range.fromPositions(model.getPositionAt(e.start), model.getPositionAt(e.end)), text: e.text }));
  const cursors = editor.getModel() === model ? editor.getSelections() : [];
  model.pushStackElement();
  model.pushEditOperations(cursors, ops, () => null);
  model.pushStackElement();
  let delta = 0;
  return edits.map(e => {
    const s = e.start + delta;
    delta += e.text.length - (e.end - e.start);
    const range = Range.fromPositions(model.getPositionAt(s), model.getPositionAt(s + e.text.length));
    const [decoration] = model.deltaDecorations([], [{ range, options: { stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } }]);
    return { range, decoration };
  });
}

/** Polish plural: 1 poprawka, 2 poprawki, 5 poprawek. */
const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);

const changeRange = c => (c.doc.model.isDisposed() ? null : c.doc.model.getDecorationRange(c.decoration));

// ------------------------------------------------------------------ highlight what changed (≈6 s from the moment it is on screen)

const FLASH_MS = 6000;

function rangeOnScreen(doc, range) {
  if (document.hidden || !editor || editor.getModel() !== doc.model || overlayOpen()) return false;
  if ($('#editor-host').classList.contains('custom')) return false;
  return editor.getVisibleRanges().some(v => v.startLineNumber <= range.endLineNumber && v.endLineNumber >= range.startLineNumber);
}

/** Highlights exactly the inserted or replaced text; a removal gets a marker where the text was. */
/** SourceKit-LSP drops the compiler's editor placeholders from fix-its: `?? <#default value#>` arrives as `?? `, a missing
 *  argument as `by: `. Put them back, as Xcode shows them, so the gap is a visible token and not broken code. */
function restoreFixPlaceholders(edit) {
  const fill = t => typeof t !== 'string' ? t
    : /\?\? $/.test(t) ? t + '<#default value#>'
    : /(^|[(,]\s*)[A-Za-z_]\w*: $/.test(t) ? t + '<#value#>'
    : t;
  if (!edit) return edit;
  const mapEdits = list => (list || []).map(e => ({ ...e, newText: fill(e.newText) }));
  const out = { ...edit };
  if (edit.changes) out.changes = Object.fromEntries(Object.entries(edit.changes).map(([u, list]) => [u, mapEdits(list)]));
  if (edit.documentChanges) out.documentChanges = edit.documentChanges.map(dc => (dc.edits ? { ...dc, edits: mapEdits(dc.edits) } : dc));
  return out;
}

/** The token a fix left to fill in (`<#default value#>`), while it is still in the text. */
function placeholderLeft(R) {
  for (const c of R.changes || []) {
    if (!c.text?.includes('<#') || c.doc.model.isDisposed()) continue;
    const r = changeRange(c);
    const line = r && c.doc.model.getLineContent(r.startLineNumber);
    const m = line && /<#(?:[^#]|#(?!>))*#>/.exec(line);
    if (m) return m[0];
  }
  return null;
}

function flashAppliedChanges(done, { reveal = true } = {}) {
  const first = done.changes[0];
  if (!first) return;
  if (reveal) {
    const r = changeRange(first);
    const ph = done.changes.find(c => c.text?.includes('<#'));
    if (r) {
      openFile(first.doc.path, { line: r.startLineNumber, col: r.startColumn, focus: true }).then(() => {
        if (editor.getModel() === first.doc.model) editor.revealRangeInCenterIfOutsideViewport(r, monaco.editor.ScrollType.Smooth);
        // a value to fill in is selected, so typing replaces it (Xcode does the same)
        const pr = ph && editor.getModel() === ph.doc.model && changeRange(ph);
        if (pr) {
          const m = ph.doc.model;
          const at = m.getOffsetAt(pr.getStartPosition()) + ph.text.indexOf('<#');
          const len = ph.text.slice(ph.text.indexOf('<#')).indexOf('#>') + 2;
          if (len > 2 && m.getValue().substr(at, len).startsWith('<#')) editor.setSelection(monaco.Range.fromPositions(m.getPositionAt(at), m.getPositionAt(at + len)));
        }
      });
    }
  }
  const byDoc = new Map();
  for (const c of done.changes) {
    const r = changeRange(c);
    if (!r) continue;
    const options = r.isEmpty()
      ? { beforeContentClassName: 'fix-flash-removed', stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges, hoverMessage: { value: L('Tu usunięto tekst', 'Text was removed here') } }
      : { inlineClassName: 'fix-flash', stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges };
    if (!byDoc.has(c.doc)) byDoc.set(c.doc, []);
    byDoc.get(c.doc).push({ range: r, options });
  }
  for (const [doc, decos] of byDoc) {
    const ids = doc.model.deltaDecorations([], decos);
    const watch = { doc, ids, seenAt: 0, started: Date.now() };
    (FIX.flashes ||= []).push(watch);
  }
  tickFlashes();
}

function tickFlashes() {
  clearTimeout(FIX.flashTimer);
  const now = Date.now();
  FIX.flashes = (FIX.flashes || []).filter(w => {
    const m = w.doc.model;
    if (m.isDisposed()) return false;
    const expire = () => { m.deltaDecorations(w.ids, []); return false; };
    if (!w.seenAt) {
      const visible = w.ids.some(id => { const r = m.getDecorationRange(id); return r && rangeOnScreen(w.doc, r); });
      if (visible) w.seenAt = now;
      else if (now - w.started > 10 * 60 * 1000) return expire();
    }
    if (w.seenAt && now - w.seenAt >= FLASH_MS) return expire();
    return true;
  });
  if (FIX.flashes.length) FIX.flashTimer = setTimeout(tickFlashes, 200);
}

// ------------------------------------------------------------------ issues → SourceKit

/** Where an issue sits in its document now (Monaco range). */
function issueRange(doc, issue) {
  const m = doc.model;
  const lines = m.getLineCount();
  const line = Math.max(1, Math.min(issue.line || 1, lines));
  const col = Math.max(1, Math.min(issue.col || 1, m.getLineMaxColumn(line)));
  let endLine = line, endCol = col;
  if (issue.endLine && (issue.endLine > issue.line || issue.endCol > issue.col)) {
    endLine = Math.min(issue.endLine, lines);
    endCol = Math.min(issue.endCol, m.getLineMaxColumn(endLine));
  }
  return new monaco.Range(line, col, endLine, endCol);
}

const anchorPos = (doc, id) => {
  const r = doc.model.isDisposed() ? null : doc.model.getDecorationRange(id);
  return r ? { line: r.startLineNumber - 1, character: r.startColumn - 1, range: r } : null;
};

/** Why SourceKit cannot answer for this document (null when it can). */
function fixUnavailableReason(doc) {
  if (!/\.swift$/i.test(doc.path)) return L('Automatyczne poprawki działają w plikach Swift.', 'Automatic fixes work in Swift files.');
  if (!insideProject(doc.path)) return L('Plik leży poza otwartym projektem — SourceKit sprawdza tylko pliki projektu.', 'The file is outside the open project — SourceKit only checks project files.');
  if (LSP.starting) return L('SourceKit jeszcze się uruchamia. Spróbuj za kilka sekund.', 'SourceKit is still starting. Try again in a few seconds.');
  if (!LSP.active) return L('SourceKit nie działa', 'SourceKit is not running') + (LSP.lastError ? ` (${LSP.lastError})` : '') + L('. Pełną listę poprawek przywróci ponowne uruchomienie SourceKit (Help ▸ Code Completion).', '. Restarting SourceKit (Help ▸ Code Completion) brings fixes back.');
  return null;
}

/** Waits for the next diagnostics SourceKit publishes for `doc` at `version` or later (push mode). */
function nextDiagnostics(doc, version, ms = 8000) {
  return new Promise(resolve => {
    const fn = (d, v, list) => { if (d === doc && v >= version) { LSP.listeners.delete(fn); clearTimeout(t); resolve(list); } };
    const t = setTimeout(() => { LSP.listeners.delete(fn); resolve(null); }, ms);
    LSP.listeners.add(fn);
  });
}

/** Asks SourceKit for the fixes of one issue in the document's current text.
 *  → { state: 'fixes' | 'none' | 'unavailable' | 'busy', reason, diag, live, options: [{ action, plan }] } */
async function queryFixes(doc, issue, anchorId) {
  const why = fixUnavailableReason(doc);
  if (why) return { state: 'unavailable', reason: why, options: [] };
  const uri = fileUri(doc.path);
  // "SourceKit did not answer" must not read as "SourceKit has no fix"
  const ask = async (method, params) => {
    for (let i = 0; ; i++) {
      const r = await api.lspRequest(method, params);
      // cancelled for a completion list (typing elsewhere): ask again shortly
      if (r?.error?.code === -32800 && i < 4) { await new Promise(res => setTimeout(res, 500)); continue; }
      return r && !r.error ? { ok: true, result: r.result } : { ok: false };
    }
  };
  const noAnswer = { state: 'unavailable', options: [], reason: L('SourceKit nie odpowiedział na czas. Spróbuj ponownie za chwilę.', 'SourceKit did not answer in time. Try again in a moment.') };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!LSP.opened.has(uri)) lspOpen(doc); else lspFlush(doc);
    const entry = LSP.opened.get(uri);
    if (!entry) return { state: 'unavailable', reason: fixUnavailableReason(doc) || L('SourceKit nie otworzył pliku.', 'SourceKit did not open the file.'), options: [] };
    const version = entry.version, versionId = doc.model.getVersionId();
    // SourceKit's own diagnostics for exactly this text: their ranges and messages are what its code actions key on
    let raw = null;
    if (LSP.pullDiagnostics) {
      const r = await ask('textDocument/diagnostic', { textDocument: { uri } });
      if (!r.ok) return noAnswer;
      if (r.result?.kind === 'full') raw = r.result.items || [];
    } else {
      raw = (entry.version === version && LSP.raw.get(norm(doc.path))) || await nextDiagnostics(doc, version);
    }
    const moved = () => doc.model.isDisposed() || doc.model.getVersionId() !== versionId || LSP.opened.get(uri) !== entry || entry.version !== version;
    if (moved()) continue;
    const where = anchorPos(doc, anchorId);
    const target = matchDiagnostic(issue, raw || [], where);
    let diag = target;
    if (!diag) {
      const r = where?.range || issueRange(doc, issue);
      diag = { range: { start: { line: r.startLineNumber - 1, character: r.startColumn - 1 }, end: { line: r.endLineNumber - 1, character: r.endColumn - 1 } },
        severity: issue.severity === 'warning' ? 2 : 1, message: issue.message, source: 'swiftc' };
    }
    const asked = await ask('textDocument/codeAction', { textDocument: { uri }, range: diag.range, context: { diagnostics: [diag], only: ['quickfix'] } });
    if (moved()) continue;
    if (!asked.ok && !target?.codeActions?.length) return noAnswer;
    const res = asked.ok ? asked.result : null;
    const actions = fixActionsFor(diag, [...(target?.codeActions || []), ...(Array.isArray(res) ? res : [])]);
    const options = [];
    const seen = new Set();
    for (const raw of actions) {
      const action = { ...raw, edit: restoreFixPlaceholders(raw.edit) };
      const plan = await planWorkspaceEdit(action.edit);
      // the same fix often comes twice (with the diagnostic and from codeAction, as `changes` and as `documentChanges`): show it once
      const key = action.title + '\u0000' + (plan.ok ? JSON.stringify(plan.files.map(f => [norm(f.doc.path), f.edits.map(e => [e.start, e.end, e.text])])) : plan.reason);
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({ action, plan });
    }
    if (moved()) continue;
    const usable = options.filter(o => o.plan.ok);
    return { state: usable.length ? 'fixes' : 'none', diag, live: !!target, version, options,
      reason: usable.length ? null : options.length ? L('SourceKit ma poprawkę, ale nie da się jej bezpiecznie zastosować: ', 'SourceKit has a fix, but it cannot be applied safely: ') + options[0].plan.reason
        : target ? L('SourceKit nie ma automatycznej poprawki dla tego błędu.', 'SourceKit has no automatic fix for this issue.')
          : L('SourceKit nie zgłasza teraz tego problemu i nie ma dla niego poprawki. Problem pochodzi z kompilacji — sprawdzisz go ponownie przez Product ▸ Build.', 'SourceKit does not report this issue right now and has no fix for it. It came from the build — check it again with Product ▸ Build.') };
  }
  return { state: 'busy', reason: L('Tekst ciągle się zmienia — spróbuj ponownie za chwilę.', 'The text keeps changing — try again in a moment.'), options: [] };
}

// ------------------------------------------------------------------ the sheet: what will change, Apply / Cancel

function issuesOnLine(doc, line) {
  const key = norm(doc.path);
  return allIssues().filter(d => d.file && norm(d.file) === key && d.line === line && d.severity !== 'note')
    .sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1));
}

/** Opens the fix sheet for one issue (from the Issue navigator, the issue banner or the gutter icon). */
async function showFixesFor(issue, { choices } = {}) {
  if (!issue?.file || overlayOpen()) return;
  closeFixSheet();
  const doc = await ensureDoc(issue.file);
  if (!doc || doc.kind !== 'file') { toast(L('Nie można otworzyć pliku z tym problemem', 'The file with this issue cannot be opened')); return; }
  if (overlayOpen()) return;
  const range = issueRange(doc, issue);
  const [anchor] = doc.model.deltaDecorations([], [{ range, options: { stickiness: monaco.editor.TrackedRangeStickiness.AlwaysGrowsWhenTypingAtEdges } }]);
  const F = FIX.sheet = { session: ++FIX.session, issue, doc, anchor, choices: choices || [issue], selected: 0, result: null, diffs: [], watchers: [], notice: '' };
  showOverlay('fix-sheet');
  renderFixSheet(F, 'searching');
  await refreshFixes(F);
}

async function refreshFixes(F, notice) {
  const session = F.session;
  F.notice = notice || '';
  F.refreshing = true;
  F.focused = false;
  renderFixSheet(F, 'searching');
  const result = await queryFixes(F.doc, F.issue, F.anchor);
  if (FIX.sheet !== F || session !== F.session) return;
  F.refreshing = false;
  const previous = F.result?.options?.[F.selected]?.action?.title;
  F.result = result;
  const usable = result.options.map((o, i) => (o.plan.ok ? i : -1)).filter(i => i >= 0);
  const same = result.options.findIndex(o => o.plan.ok && o.action.title === previous);
  const preferred = result.options.findIndex(o => o.plan.ok && o.action.isPreferred);
  F.selected = same >= 0 ? same : preferred >= 0 && usable.length === 1 ? preferred : usable[0] ?? 0;
  F.stale = false;
  watchFixFiles(F);
  renderFixSheet(F, result.state);
  setAvailability(F.issue, result);
}

/** While the preview is open, any change to a file it covers makes the preview stale: it is refreshed before anything is applied. */
function watchFixFiles(F) {
  for (const w of F.watchers) w.dispose();
  F.watchers = [];
  const docs = new Set([F.doc]);
  for (const o of F.result?.options || []) if (o.plan.ok) for (const f of o.plan.files) docs.add(f.doc);
  for (const d of docs) {
    F.watchers.push(d.model.onDidChangeContent(() => {
      if (FIX.sheet !== F || F.stale) return;
      F.stale = true;
      clearTimeout(F.staleTimer);
      F.staleTimer = setTimeout(() => {
        if (FIX.sheet === F) refreshFixes(F, L('Tekst zmienił się po otwarciu podglądu — poprawka została przygotowana od nowa dla aktualnej treści. Sprawdź ją przed zastosowaniem.', 'The text changed after the preview opened — the fix was prepared again for the current text. Check it before applying.'));
      }, 350);
      renderFixSheet(F, 'searching');
    }));
  }
}

function closeFixSheet() {
  const F = FIX.sheet;
  if (!F) return;
  FIX.sheet = null;
  FIX.session++;
  clearTimeout(F.staleTimer);
  for (const w of F.watchers) w.dispose();
  disposeFixDiffs(F);
  if (!F.keepAnchor && !F.doc.model.isDisposed()) F.doc.model.deltaDecorations([F.anchor], []);
}

function disposeFixDiffs(F) {
  for (const d of F.diffs) { try { d.editor.dispose(); d.original.dispose(); d.modified.dispose(); } catch {} }
  F.diffs = [];
}

function renderFixSheet(F, state) {
  if (FIX.sheet !== F) return;
  const issue = F.issue;
  const sev = issue.severity === 'warning' ? 'warning' : 'error';
  $('#fix-title').innerHTML = `<span class="sev-${sev}">${icon(sev === 'error' ? 'xmarkCircle' : 'warning')}</span><span>${esc(issue.message)}</span>`;
  const from = F.result ? (F.result.live ? L('zgłasza SourceKit na żywo', 'reported live by SourceKit') : L('zgłosiła kompilacja', 'reported by the build')) : '';
  const line = anchorPos(F.doc, F.anchor)?.range.startLineNumber || issue.line;   // where the issue is now, after any edits
  $('#fix-where').textContent = `${basename(issue.file)}, ${L('wiersz', 'line')} ${line}${from ? ' · ' + from : ''}`;
  const pick = $('#fix-issue-pick');
  pick.hidden = F.choices.length < 2;
  if (F.choices.length > 1) {
    // twins (the same message twice on a line) are told apart by where they are and the code they point at
    const at = d => {
      if (F.doc.model.isDisposed()) return '';
      const code = F.doc.model.getValueInRange(issueRange(F.doc, d)).trim().replace(/\s+/g, ' ');
      return ` — ${L('kolumna', 'column')} ${d.col || 1}${code ? `: ${code.length > 24 ? code.slice(0, 23) + '…' : code}` : ''}`;
    };
    pick.innerHTML = F.choices.map((d, i) => `<option value="${i}" ${d === issue ? 'selected' : ''}>${esc(d.message + at(d))}</option>`).join('');
  }
  const options = F.result?.options || [];
  const busy = state === 'searching' || F.refreshing || F.stale;
  const status = $('#fix-status');
  status.className = 'fix-status';
  if (busy) status.innerHTML = `<span class="fix-spin"></span>${esc(F.stale ? L('Tekst się zmienił — odświeżam poprawkę…', 'The text changed — refreshing the fix…') : L('Pytam SourceKit o poprawki dla tego problemu…', 'Asking SourceKit for fixes for this issue…'))}`;
  else if (state === 'fixes') {
    const n = options.filter(o => o.plan.ok).length;
    status.textContent = n === 1 ? L('Jest poprawka dla tego problemu.', 'There is a fix for this issue.') : L(`SourceKit proponuje ${n} ${plural(n, 'poprawkę', 'poprawki', 'poprawek')} — wybierz jedną.`, `SourceKit offers ${n} fixes — pick one.`);
  } else {
    status.classList.add('none');
    status.innerHTML = `<b>${esc(state === 'unavailable' ? L('Poprawki są teraz niedostępne.', 'Fixes are unavailable right now.') : state === 'busy' ? L('Nie udało się przygotować poprawki.', 'The fix could not be prepared.') : L('Brak automatycznej poprawki.', 'No automatic fix.'))}</b> ${esc(F.result?.reason || '')}`;
  }
  $('#fix-notice').hidden = !F.notice;
  $('#fix-notice').textContent = F.notice;
  // the choices
  const list = $('#fix-options');
  const showList = !busy && state === 'fixes' && options.length > 1;
  list.hidden = !showList;
  if (!showList) list.textContent = '';
  if (showList) {
    list.innerHTML = options.map((o, i) => `<label class="fix-option ${o.plan.ok ? '' : 'off'}">
      <input type="radio" name="fix-option" value="${i}" ${i === F.selected ? 'checked' : ''} ${o.plan.ok ? '' : 'disabled'}>
      <span><b>${esc(o.action.title)}</b><span class="sub">${o.plan.ok ? o.plan.files.flatMap(f => f.edits.map(e => previewPhrase({ ...e, name: f.name }))).join('; ') : esc(o.plan.reason)}</span></span></label>`).join('');
  }
  // what will change
  const chosen = !busy && state === 'fixes' ? options[F.selected] : null;
  $('#fix-preview').hidden = !chosen?.plan.ok;
  disposeFixDiffs(F);
  if (chosen?.plan.ok) renderFixPreview(F, chosen);
  $('#fix-apply').hidden = state !== 'fixes' && !busy;
  $('#fix-apply').disabled = busy || !chosen?.plan.ok;
  $('#fix-cancel').textContent = state === 'fixes' || busy ? L('Anuluj', 'Cancel') : L('Zamknij', 'Close');
  $('#fix-goto').hidden = false;
  if (!busy && !F.focused) { F.focused = true; (chosen?.plan.ok ? $('#fix-apply') : $('#fix-goto')).focus(); }
}

/** One small inline diff per group of nearby changes, with the file name, plus a sentence naming the exact text. */
function renderFixPreview(F, option) {
  const host = $('#fix-diffs');
  host.innerHTML = '';
  const changes = option.plan.files.flatMap(f => f.edits.map(e => ({ ...e, name: f.name })));
  const nf = option.plan.files.length;
  $('#fix-summary').innerHTML = changes.length === 1 ? previewPhrase(changes[0]) + '.'
    : L(`${changes.length} ${plural(changes.length, 'zmiana', 'zmiany', 'zmian')} w ${nf} ${nf === 1 ? 'pliku' : 'plikach'}:`, `${changes.length} changes in ${nf} file${nf === 1 ? '' : 's'}:`)
      + '<ul>' + changes.map(c => `<li>${previewPhrase(c)}</li>`).join('') + '</ul>';
  const lang = F.doc.model.getLanguageId();
  for (const f of option.plan.files) {
    const m = f.doc.model;
    const text = m.getValue();
    // group edits whose lines are close, each group gets 2 lines of context
    const groups = [];
    for (const e of f.edits) {
      const a = m.getPositionAt(e.start).lineNumber, b = m.getPositionAt(e.end).lineNumber;
      const g = groups[groups.length - 1];
      if (g && a - g.to <= 4) { g.to = Math.max(g.to, b); g.edits.push(e); } else groups.push({ from: a, to: b, edits: [e] });
    }
    for (const g of groups) {
      const from = Math.max(1, g.from - 2), to = Math.min(m.getLineCount(), g.to + 2);
      const startOff = m.getOffsetAt({ lineNumber: from, column: 1 }), endOff = m.getOffsetAt({ lineNumber: to, column: m.getLineMaxColumn(to) });
      let after = text.slice(startOff, endOff);
      for (const e of [...g.edits].sort((x, y) => y.start - x.start)) after = after.slice(0, e.start - startOff) + e.text + after.slice(e.end - startOff);
      const box = document.createElement('div');
      box.className = 'fix-file';
      box.innerHTML = `<div class="fix-file-name">${fileBadge(f.name, 'file')}<span>${esc(f.name)}</span><span class="sub">${L('wiersze', 'lines')} ${from}–${to}</span></div><div class="fix-diff"></div>`;
      host.appendChild(box);
      const original = monaco.editor.createModel(text.slice(startOff, endOff), lang);
      const modified = monaco.editor.createModel(after, lang);
      const diff = monaco.editor.createDiffEditor(box.querySelector('.fix-diff'), {
        readOnly: true, originalEditable: false, automaticLayout: true, renderSideBySide: false, useInlineViewWhenSpaceIsLimited: true,
        ignoreTrimWhitespace: false, renderIndicators: true, renderMarginRevertIcon: false, renderGutterMenu: false, renderOverviewRuler: false,
        minimap: { enabled: false }, scrollBeyondLastLine: false, glyphMargin: false, folding: false, stickyScroll: { enabled: false },
        lineNumbers: n => String(n + from - 1), lineNumbersMinChars: 3, lineDecorationsWidth: 6, contextmenu: false,
        scrollbar: { vertical: 'hidden', horizontal: 'auto', handleMouseWheel: false, alwaysConsumeMouseWheel: false },
        fontFamily: setting('codeFont') || DEFAULT_CODE_FONT, fontSize: setting('fontSize') || 13,
        originalAriaLabel: L('Przed', 'Before'), modifiedAriaLabel: L('Po', 'After'),
      });
      diff.setModel({ original, modified });
      const fit = () => {
        const h = Math.min(260, Math.max(40, diff.getModifiedEditor().getContentHeight() + 2));
        box.querySelector('.fix-diff').style.height = h + 'px';
        diff.layout();
      };
      diff.onDidUpdateDiff(fit);
      fit();
      F.diffs.push({ editor: diff, original, modified });
    }
  }
}

async function applyChosenFix() {
  const F = FIX.sheet;
  if (!F || F.refreshing || F.stale) return;
  const option = F.result?.options?.[F.selected];
  if (!option?.plan.ok) return;
  // the preview must match the buffer now: otherwise build the fix again for the current text and let the user look first
  if (planStale(option.plan)) {
    await refreshFixes(F, L('Tekst zmienił się po otwarciu podglądu — poprawka została przygotowana od nowa. Sprawdź ją i kliknij „Zastosuj” ponownie.', 'The text changed after the preview opened — the fix was prepared again. Check it and click Apply again.'));
    return;
  }
  const done = applyEditPlan(option.plan);
  if (!done.ok) {
    if (done.stale) await refreshFixes(F, done.reason);
    else { F.notice = done.reason; renderFixSheet(F, F.result.state); }
    return;
  }
  F.keepAnchor = true;
  const live = F.result.live;
  const verify = { doc: F.doc, anchor: F.anchor, message: F.issue.message, line: F.issue.line, col: F.issue.col, severity: F.issue.severity, live, title: option.action.title };
  hideOverlay('fix-sheet');
  showFixResult(done, verify);
  flashAppliedChanges(done);
  forgetAvailability();
}

$('#fix-h').textContent = L('Co zostanie zmienione', 'What will change');
$('#fix-goto').textContent = L('Przejdź do miejsca błędu', 'Go to the Issue');
$('#fix-apply').textContent = L('Zastosuj', 'Apply');
$('#fr-undo').textContent = L('Cofnij', 'Undo');
$('#fr-undo').title = L('Przywraca tekst sprzed tej poprawki, nie ruszając późniejszych zmian', 'Puts back the text from before this fix without touching later edits');
$('#fr-build').textContent = L('Sprawdź kompilacją', 'Check with a Build');
$('#fix-apply').onclick = () => applyChosenFix();
$('#fix-cancel').onclick = () => hideOverlay('fix-sheet');
$('#fix-goto').onclick = () => {
  const F = FIX.sheet;
  if (!F) return;
  const r = anchorPos(F.doc, F.anchor)?.range || issueRange(F.doc, F.issue);
  const path = F.doc.path;
  hideOverlay('fix-sheet');
  openFile(path, { line: r.startLineNumber, col: r.startColumn, select: r.isEmpty() ? null : new monaco.Selection(r.startLineNumber, r.startColumn, r.endLineNumber, r.endColumn) });
};
$('#fix-options').addEventListener('change', e => {
  const F = FIX.sheet;
  if (!F || e.target.name !== 'fix-option') return;
  F.selected = +e.target.value;
  renderFixSheet(F, F.result.state);
});
$('#fix-issue-pick').addEventListener('change', e => {
  const F = FIX.sheet;
  if (!F) return;
  const issue = F.choices[+e.target.value];
  const choices = F.choices;
  hideOverlay('fix-sheet');
  showFixesFor(issue, { choices });
});

// ------------------------------------------------------------------ after applying: result, highlight, Undo, proof

function showFixResult(done, verify) {
  dropFixResult();
  const R = FIX.result = { ...done, verify, state: 'applied' };
  renderFixResult(R);
  startVerification(R);
}

function dropFixResult() {
  const R = FIX.result;
  if (!R) return;
  FIX.result = null;
  clearTimeout(R.timer);
  if (R.listener) LSP.listeners.delete(R.listener);
  for (const c of R.changes) if (!c.doc.model.isDisposed()) c.doc.model.deltaDecorations([c.decoration], []);
  if (!R.verify.doc.model.isDisposed()) R.verify.doc.model.deltaDecorations([R.verify.anchor], []);
  $('#fix-result').hidden = true;
}

function renderFixResult(R) {
  const el = $('#fix-result');
  el.hidden = false;
  const files = new Set(R.changes.map(c => c.doc));
  const one = R.changes.length === 1;
  $('#fr-title').textContent = R.undone ? L('Cofnięto zmianę', 'Change undone') : L('Zastosowano zmianę', 'Change applied');
  $('#fr-text').innerHTML = one ? `${changePhrase(R.changes[0])} ${changePlace(R.changes[0])}.`
    : L(`Zmieniono ${R.changes.length} ${plural(R.changes.length, 'miejsce', 'miejsca', 'miejsc')} w ${files.size} ${files.size === 1 ? 'pliku' : 'plikach'} — kliknij, aby przejść:`, `Changed ${R.changes.length} places in ${files.size} file${files.size === 1 ? '' : 's'} — click to go there:`);
  $('#fr-list').hidden = one;
  $('#fr-list').innerHTML = one ? '' : R.changes.map((c, i) => `<button class="fr-item" data-change="${i}">${changePhrase(c)} ${changePlace(c)}</button>`).join('');
  const v = $('#fr-verify');
  v.className = 'fr-verify ' + (R.state || '');
  v.innerHTML = esc(R.verifyText || '');
  if (R.state === 'checking') v.insertAdjacentHTML('afterbegin', '<span class="fix-spin"></span>');
  $('#fr-build').hidden = !(R.offerBuild && !R.undone);
  $('#fr-build').disabled = !!R.awaitBuild;
  $('#fr-undo').hidden = !!R.undone;
}

function setVerify(R, state, text, { offerBuild } = {}) {
  if (FIX.result !== R) return;
  R.state = state;
  R.verifyText = text;
  if (offerBuild !== undefined) R.offerBuild = offerBuild;
  renderFixResult(R);
}

/** "Change applied" is not "issue fixed": the issue counts as fixed only when SourceKit has checked the new text (or the next build passes). */
function startVerification(R) {
  const { doc } = R.verify;
  clearTimeout(R.timer);
  if (R.listener) LSP.listeners.delete(R.listener);
  if (!R.verify.live || !LSP.active || !lspWants(doc)) {
    setVerify(R, 'build', L('Ten problem zgłosiła kompilacja. Czy jest naprawiony, pokaże kolejna kompilacja.', 'The build reported this issue. The next build shows whether it is fixed.'), { offerBuild: true });
    return;
  }
  const uri = fileUri(doc.path);
  if (!LSP.opened.has(uri)) lspOpen(doc); else lspFlush(doc);   // send the new text now, not after the typing pause
  const minVersion = LSP.opened.get(uri)?.version ?? Infinity;
  setVerify(R, 'checking', L('Sprawdzam w SourceKit, czy problem zniknął…', 'Checking with SourceKit whether the issue is gone…'), { offerBuild: false });
  // stays registered while the card is shown: if the issue comes back later (Ctrl+Z, more typing), the card says so
  R.listener = (d, version, diags) => {
    if (d !== doc || version < minVersion || FIX.result !== R || R.undone) return;
    clearTimeout(R.timer);
    const first = R.checkedVersion == null;
    R.checkedVersion = version;
    const where = anchorPos(doc, R.verify.anchor);
    const key = fixMessageKey(R.verify.message);
    // the same message elsewhere (a twin error further along the line) is not "still there"
    const still = where
      ? diags.find(x => x?.range?.start && fixMessageKey(x.message) === key && monaco.Range.areIntersectingOrTouching(where.range, fromLspRange(x.range)))
      : matchDiagnostic({ message: R.verify.message, line: R.verify.line, col: R.verify.col }, diags, null);
    const errors = diags.filter(x => x.severity === 1).length;
    if (still) {
      const line = still.range.start.line + 1;
      setVerify(R, 'still', first
        ? L(`Zmiana jest w pliku, ale SourceKit nadal zgłasza ten problem (wiersz ${line}).`, `The change is in the file, but SourceKit still reports this issue (line ${line}).`)
        : L(`SourceKit znowu zgłasza ten problem (wiersz ${line}) — poprawka została zmieniona albo cofnięta.`, `SourceKit reports this issue again (line ${line}) — the fix was edited or undone.`), { offerBuild: true });
    } else if (placeholderLeft(R)) {
      // like Xcode's "?? <#default value#>": the issue is gone, but the code will not build until the value is typed in
      setVerify(R, 'unknown', L(`SourceKit już nie zgłasza tego problemu. Wpisz jeszcze wartość w miejsce ${placeholderLeft(R)} — dopiero wtedy kod się skompiluje.`,
        `SourceKit no longer reports this issue. Type a value in place of ${placeholderLeft(R)} — the code builds once it is filled in.`), { offerBuild: false });
    } else {
      setVerify(R, 'fixed', L('Błąd naprawiony — SourceKit sprawdził nową wersję pliku i już go nie zgłasza.', 'Issue fixed — SourceKit checked the new version of the file and no longer reports it.')
        + (errors ? ' ' + L(`W pliku zostało błędów: ${errors}.`, `Errors left in the file: ${errors}.`) : ''), { offerBuild: false });
    }
  };
  LSP.listeners.add(R.listener);
  R.timer = setTimeout(() => {
    if (R.checkedVersion != null) return;
    if (doc.model.isDisposed() || !LSP.opened.has(uri)) {
      setVerify(R, 'unknown', L('Plik zamknięto, zanim SourceKit go sprawdził — wynik pokaże kompilacja.', 'The file was closed before SourceKit checked it — a build will tell.'), { offerBuild: true });
      return;
    }
    setVerify(R, 'unknown', L('SourceKit nie odpowiedział — nie wiadomo jeszcze, czy problem zniknął. Sprawdź kompilacją.', 'SourceKit did not answer — it is not known yet whether the issue is gone. Check with a build.'), { offerBuild: true });
  }, 45000);
}

/** Undo only this fix: puts back the original text where the fix's text still is, and refuses if it was edited since. */
function undoFix(R) {
  if (!R || R.undone) return;
  const ops = new Map();
  for (const c of R.changes) {
    const m = c.doc.model;
    if (m.isDisposed()) {
      setVerify(R, R.state, L(`Nie cofam: ${c.name} został zamknięty. Otwórz plik i popraw tekst ręcznie.`, `Not undone: ${c.name} was closed. Open the file and change the text by hand.`));
      return;
    }
    const r = changeRange(c);
    if (!r || m.getValueInRange(r) !== c.text) {
      setVerify(R, R.state, L(`Nie cofam: tekst poprawki w ${c.name}, wiersz ${r ? r.startLineNumber : c.line} zmienił się od tamtej pory. Późniejsze zmiany zostają (Ctrl+Z cofa krok po kroku).`, `Not undone: the fixed text in ${c.name}, line ${r ? r.startLineNumber : c.line} has changed since. Later edits stay (Ctrl+Z undoes step by step).`));
      return;
    }
    if (!ops.has(c.doc)) ops.set(c.doc, []);
    ops.get(c.doc).push({ range: r, text: c.oldText, change: c });
  }
  const restored = [];
  for (const [doc, list] of ops) {
    const m = doc.model;
    const edits = list.map(o => ({ start: m.getOffsetAt(o.range.getStartPosition()), end: m.getOffsetAt(o.range.getEndPosition()), text: o.text, change: o.change }))
      .sort((a, b) => a.start - b.start);
    const ranges = editOffsets(m, edits);
    edits.forEach((e, i) => {
      m.deltaDecorations([e.change.decoration], []);
      restored.push({ ...e.change, decoration: ranges[i].decoration, text: e.text, oldText: e.change.text, line: ranges[i].range.startLineNumber });
    });
  }
  clearTimeout(R.timer);
  if (R.listener) LSP.listeners.delete(R.listener);
  R.undone = true;
  R.changes = restored;
  R.awaitBuild = false;
  setVerify(R, 'undone', L('Przywrócono poprzedni tekst. Twoje pozostałe zmiany zostały nietknięte.', 'The previous text is back. Your other edits are untouched.'), { offerBuild: false });
  flashAppliedChanges({ changes: restored });
  forgetAvailability();
}

$('#fr-undo').onclick = () => undoFix(FIX.result);
$('#fr-close').onclick = () => dropFixResult();
$('#fr-list').addEventListener('click', e => {
  const b = e.target.closest('[data-change]');
  const R = FIX.result;
  if (!b || !R) return;
  const c = R.changes[+b.dataset.change];
  const r = c && changeRange(c);
  if (!r) return;
  openFile(c.doc.path, { line: r.startLineNumber, col: r.startColumn }).then(() => flashAppliedChanges({ changes: [c] }, { reveal: false }));
});
$('#fr-build').onclick = () => {
  const R = FIX.result;
  if (!R || R.awaitBuild) return;
  R.awaitBuild = true;
  R.buildAfter = S.reportSeq;   // only a report started after this click counts (0 before the first build)
  setVerify(R, 'checking', L('Kompiluję, żeby sprawdzić poprawkę…', 'Building to check the fix…'), { offerBuild: true });
  runAction('build');
};

// the build after "Check with a Build" decides
api.on('build:event', ev => {
  const R = FIX.result;
  if (!R || !R.awaitBuild || ev.type !== 'build-end') return;
  const report = S.currentReport;
  if (!report || report.id <= R.buildAfter || report.preview || report.action !== 'build') return;
  R.awaitBuild = false;
  const doc = R.verify.doc;
  if (doc.model.isDisposed()) return;
  if (!report.versions.has(norm(doc.path)) || report.versions.get(norm(doc.path)) !== doc.model.getVersionId()) {
    setVerify(R, 'unknown', L(`Kompilacja sprawdziła wersję z dysku, a ${basename(doc.path)} ma niezapisane zmiany. Zapisz plik (Ctrl+S) i sprawdź ponownie.`, `The build checked the version on disk, but ${basename(doc.path)} has unsaved changes. Save it (Ctrl+S) and check again.`), { offerBuild: true });
    return;
  }
  const where = anchorPos(doc, R.verify.anchor);
  const key = fixMessageKey(R.verify.message);
  // the compiler reports a position: it must fall on the fixed spot (a twin error elsewhere on the line is another issue)
  const onSpot = d => (where ? d.line === where.range.startLineNumber && d.col >= where.range.startColumn - 1 && d.col <= where.range.endColumn + 1
    : Math.abs(d.line - R.verify.line) <= 2);
  const still = S.diags.find(d => d.file && norm(d.file) === norm(doc.path) && fixMessageKey(d.message) === key && onSpot(d));
  const others = S.diags.filter(d => d.severity === 'error').length;
  if (still) setVerify(R, 'still', L(`Kompilacja nadal zgłasza ten problem (wiersz ${still.line}).`, `The build still reports this issue (line ${still.line}).`), { offerBuild: true });
  else if (ev.ok) setVerify(R, 'fixed', L('Błąd naprawiony — kompilacja zakończyła się powodzeniem.', 'Issue fixed — the build succeeded.'), { offerBuild: false });
  else setVerify(R, 'fixed', L(`Ten błąd zniknął z kompilacji, ale zostały inne błędy: ${others}. Zobaczysz je w Issues.`, `This issue is gone from the build, but other errors remain: ${others}. See Issues.`), { offerBuild: false });
});

// ------------------------------------------------------------------ entry points: Issue navigator, issue banners, gutter icons

function issueSignature(d) { return [norm(d.file), d.line, d.col, fixMessageKey(d.message)].join('|'); }

function setAvailability(issue, result) {
  if (!issue?.file) return;
  const usable = result.options?.filter(o => o.plan.ok).length || 0;
  FIX.avail.set(issueSignature(issue), { state: usable ? 'fixes' : result.state, count: usable, title: usable ? result.options.find(o => o.plan.ok).action.title : '' });
  renderIssues();
}
function forgetAvailability() { FIX.avail.clear(); }

/** The line under an issue in the Issue navigator: is there a fix? */
function fixAvailabilityHtml(d) {
  const a = FIX.avail.get(issueSignature(d));
  if (!a) return '';
  if (a.state === 'checking') return `<div class="fix-avail">${esc(L('Szukam poprawki…', 'Looking for a fix…'))}</div>`;
  if (a.state === 'fixes') return `<div class="fix-avail ok">${esc(a.count > 1 ? L(`Dostępne poprawki: ${a.count} — kliknij „Napraw…”`, `${a.count} fixes available — click Fix…`) : L(`Dostępna poprawka: ${a.title}`, `Fix available: ${a.title}`))}</div>`;
  if (a.state === 'unavailable') return `<div class="fix-avail">${esc(L('Poprawki chwilowo niedostępne — kliknij „Napraw…”, żeby zobaczyć powód', 'Fixes unavailable right now — click Fix… to see why'))}</div>`;
  return `<div class="fix-avail">${esc(L('Brak automatycznej poprawki', 'No automatic fix'))}</div>`;
}

async function probeAvailability(issue) {
  const doc = await ensureDoc(issue.file);
  if (!doc) return;
  const sig = issueSignature(issue);
  if (FIX.avail.get(sig)?.state === 'checking') return;
  FIX.avail.set(sig, { state: 'checking' });
  renderIssues();
  const [anchor] = doc.model.deltaDecorations([], [{ range: issueRange(doc, issue), options: { stickiness: monaco.editor.TrackedRangeStickiness.AlwaysGrowsWhenTypingAtEdges } }]);
  try {
    const result = await queryFixes(doc, issue, anchor);
    setAvailability(issue, result);
  } catch { FIX.avail.delete(sig); renderIssues(); }
  finally { if (!doc.model.isDisposed()) doc.model.deltaDecorations([anchor], []); }
}

// the Fix… button wins over the row's own click (which opens the file)
$('#issue-list').addEventListener('click', e => {
  const b = e.target.closest('.issue-fix');
  if (!b) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  const issue = S.issueRows?.[+b.dataset.fix];
  if (issue) showFixesFor(issue);
}, true);
// clicking a row goes to the issue (app.js) and says whether a fix exists
$('#issue-list').addEventListener('click', e => {
  const row = e.target.closest('[data-issue]');
  const issue = row && S.issueRows?.[+row.dataset.issue];
  if (!issue?.file || !(issue.line > 0)) return;
  S.issueSelected = issueSignature(issue);
  probeAvailability(issue);
});
$('#issue-list').addEventListener('contextmenu', async e => {
  const row = e.target.closest('[data-issue]');
  const issue = row && S.issueRows?.[+row.dataset.issue];
  if (!issue?.file) return;
  e.preventDefault();
  const id = await popupMenu([
    { id: 'fix', label: L('Napraw…', 'Fix…') },
    { id: 'go', label: L('Przejdź do problemu', 'Go to Issue') },
  ], e.clientX, e.clientY);
  if (id === 'fix') showFixesFor(issue);
  if (id === 'go') openFile(issue.file, { line: issue.line, col: issue.col });
});

function initFixEntryPoints() {
  const T = monaco.editor.MouseTargetType;
  editor.onMouseDown(e => {
    const t = e.target;
    if (!t || !e.event.leftButton || !t.position) return;
    const banner = t.type === T.CONTENT_TEXT && !!t.detail?.injectedText && /xc-inline-/.test(t.element?.className || '');
    const glyph = t.type === T.GUTTER_GLYPH_MARGIN;
    if (!banner && !glyph) return;
    const doc = activeDoc();
    if (!doc || doc.kind !== 'file') return;
    const list = issuesOnLine(doc, t.position.lineNumber);
    if (!list.length) return;
    if (banner) { e.event.preventDefault(); e.event.stopPropagation(); }
    setTimeout(() => showFixesFor(list[0], { choices: list }), 0);
  });
  editor.addAction({
    id: 'xc.fixIssue', label: L('Napraw problem w tym wierszu…', 'Fix Issue on This Line…'), contextMenuGroupId: '1_modification', contextMenuOrder: 0,
    run: () => {
      const doc = activeDoc();
      if (!doc || doc.kind !== 'file') return;
      const list = issuesOnLine(doc, editor.getPosition().lineNumber);
      if (!list.length) { toast(L('W tym wierszu nie ma problemu do naprawienia', 'There is no issue on this line')); return; }
      showFixesFor(list[0], { choices: list });
    },
  });
}
