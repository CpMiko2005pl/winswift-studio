'use strict';
// Xcode-style placeholders: a completed call reads `load(from: <#String#>)`. The editor shows <#String#> as one rounded token,
// Tab selects the next token, clicking or arrowing into a token selects all of it, and typing replaces it. SourceKit and the
// compiler see `<#String#>` as an editor placeholder (like in Xcode), not as the valid expression `String`.

const PH_RE = /<#((?:[^#\r\n]|#(?!>))*?)#>/g;

/** `${1:String}` → `${1:<#String#>}` in a snippet (Monaco/LSP syntax). Placeholders that contain others (closures) keep
 *  their own text and only the inner ones become tokens. Escapes are left as they are. */
function xcodePlaceholders(snippet, { keep = null } = {}) {
  const s = String(snippet);
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) { out += c + s[i + 1]; i += 2; continue; }
    const m = c === '$' && /^\$\{(\d+):/.exec(s.slice(i));
    if (!m) { out += c; i++; continue; }
    // find the matching closing brace, skipping escapes and nested ${…}
    let depth = 1, j = i + m[0].length;
    for (; j < s.length && depth; j++) {
      if (s[j] === '\\') { j++; continue; }
      if (s[j] === '$' && s[j + 1] === '{') { depth++; j++; continue; }
      if (s[j] === '}') depth--;
    }
    if (depth) { out += s.slice(i); break; }   // unbalanced: leave the rest alone
    const inner = s.slice(i + m[0].length, j - 1);
    if (/\$\{\d+/.test(inner)) out += m[0] + xcodePlaceholders(inner, { keep }) + '}';
    else if (!inner.trim() || /^<#.*#>$/.test(inner) || keep?.test(inner)) out += m[0] + inner + '}';
    else out += `${m[0]}<#${inner}#>}`;
    i = j;
  }
  return out;
}

/** The placeholder tokens of one line: [{ start, end }] in columns (end exclusive), Monaco 1-based. */
function placeholdersOnLine(model, line) {
  const text = model.getLineContent(line);
  const out = [];
  PH_RE.lastIndex = 0;
  let m;
  while ((m = PH_RE.exec(text))) out.push({ start: m.index + 1, end: m.index + m[0].length + 1 });
  return out;
}

const PH = { deco: null, selected: null, nextKey: null, prevKey: null, timer: null };

function placeholderRange(line, p) { return new monaco.Range(line, p.start, line, p.end); }

/** Every token in the model, in order (capped: a generated file full of them should not slow typing down). */
function allPlaceholders(model, limit = 2000) {
  const out = [];
  const matches = model.findMatches('<#', false, false, true, null, false, limit);
  const lines = [...new Set(matches.map(m => m.range.startLineNumber))];
  for (const line of lines) for (const p of placeholdersOnLine(model, line)) out.push(placeholderRange(line, p));
  return out;
}

function renderPlaceholders() {
  const model = editor.getModel();
  if (!model || !PH.deco) return;
  const decos = [];
  const sel = editor.getSelection();
  for (const r of allPlaceholders(model)) {
    const chosen = sel && sel.equalsRange(r);
    const cls = chosen ? 'xc-ph xc-ph-sel' : 'xc-ph';
    // the token, and its <# #> marks shrunk to nothing (they stay in the text, as in Xcode's files)
    decos.push({ range: r, options: { inlineClassName: cls, inlineClassNameAffectsLetterSpacing: true, stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } });
    decos.push({ range: new monaco.Range(r.startLineNumber, r.startColumn, r.startLineNumber, r.startColumn + 2), options: { inlineClassName: 'xc-ph-mark', inlineClassNameAffectsLetterSpacing: true } });
    decos.push({ range: new monaco.Range(r.endLineNumber, r.endColumn - 2, r.endLineNumber, r.endColumn), options: { inlineClassName: 'xc-ph-mark', inlineClassNameAffectsLetterSpacing: true } });
  }
  PH.deco.set(decos);
  updatePlaceholderKeys();
}

/** Tab goes to the next token when the selection is a token, or when one follows on the cursor's line (Shift+Tab: back). */
function placeholderTarget(dir) {
  const model = editor.getModel();
  const sel = editor.getSelection();
  if (!model || !sel) return null;
  const list = allPlaceholders(model);
  if (!list.length) return null;
  const onToken = list.some(r => r.equalsRange(sel));
  if (dir > 0) {
    const after = sel.getEndPosition();
    const next = list.find(r => monaco.Position.isBefore(after, r.getStartPosition()) || after.equals(r.getStartPosition()) && !r.equalsRange(sel));
    if (!next) return null;
    return onToken || next.startLineNumber === after.lineNumber ? next : null;
  }
  const before = sel.getStartPosition();
  const prev = [...list].reverse().find(r => monaco.Position.isBefore(r.getEndPosition(), before) || r.getEndPosition().equals(before) && !r.equalsRange(sel));
  if (!prev) return null;
  return onToken || prev.endLineNumber === before.lineNumber ? prev : null;
}

function updatePlaceholderKeys() {
  PH.nextKey?.set(!!placeholderTarget(1));
  PH.prevKey?.set(!!placeholderTarget(-1));
}

function selectPlaceholder(r) {
  editor.setSelection(r);
  editor.revealRangeInCenterIfOutsideViewport(r);
}

function initPlaceholders() {
  PH.deco = editor.createDecorationsCollection();
  PH.nextKey = editor.createContextKey('xcPlaceholderNext', false);
  PH.prevKey = editor.createContextKey('xcPlaceholderPrev', false);
  const soon = () => { clearTimeout(PH.timer); PH.timer = setTimeout(renderPlaceholders, 30); };
  editor.onDidChangeModel(soon);
  editor.onDidChangeModelContent(soon);
  // a click or an arrow key that lands inside a token selects the whole token (it behaves as one piece). Monaco is still
  // moving the cursor while it reports the change (a click finishes on mouse up), so this runs right after.
  const snap = () => setTimeout(() => {
    const sel = editor.getSelection();
    const model = editor.getModel();
    if (!model || !sel || !sel.isEmpty()) return;
    const p = placeholdersOnLine(model, sel.startLineNumber).find(t => sel.startColumn > t.start && sel.startColumn < t.end);
    if (p) editor.setSelection(placeholderRange(sel.startLineNumber, p));
  }, 0);
  editor.onDidChangeCursorSelection(e => {
    if (e.source === 'keyboard' && e.reason === 3 /* explicit move */) snap();
    soon();
  });
  editor.onMouseUp(snap);
  const when = '!suggestWidgetVisible && !inSnippetMode';
  editor.addCommand(monaco.KeyCode.Tab, () => { const r = placeholderTarget(1); if (r) selectPlaceholder(r); }, `${when} && xcPlaceholderNext`);
  editor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.Tab, () => { const r = placeholderTarget(-1); if (r) selectPlaceholder(r); }, `${when} && xcPlaceholderPrev`);
  renderPlaceholders();
}
