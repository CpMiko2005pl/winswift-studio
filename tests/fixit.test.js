'use strict';
// Fix-its: exact LSP → buffer mapping, the smallest edit, only the issue's own quick fixes, all-or-nothing plans,
// Undo that leaves later edits alone, and workspace/applyEdit answered only after the editor applied the edit.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// ------------------------------------------------------------------ a small text model with Monaco's API surface
class Range {
  constructor(sl, sc, el, ec) { Object.assign(this, { startLineNumber: sl, startColumn: sc, endLineNumber: el, endColumn: ec }); }
  static fromPositions(a, b = a) { return new Range(a.lineNumber, a.column, b.lineNumber, b.column); }
  isEmpty() { return this.startLineNumber === this.endLineNumber && this.startColumn === this.endColumn; }
  getStartPosition() { return { lineNumber: this.startLineNumber, column: this.startColumn }; }
  getEndPosition() { return { lineNumber: this.endLineNumber, column: this.endColumn }; }
}
class Model {
  constructor(text, eol = '\n') { this.text = text; this.eol = eol; this.version = 1; this.decos = new Map(); this.nextDeco = 1; this.stack = 0; this.listeners = []; }
  getValue() { return this.text; }
  getEOL() { return this.eol; }
  getVersionId() { return this.version; }
  isDisposed() { return false; }
  getLanguageId() { return 'swift-xcode'; }
  getOffsetAt(p) { const lines = this.text.split('\n'); let o = 0; for (let i = 0; i < p.lineNumber - 1; i++) o += lines[i].length + 1; return o + p.column - 1; }
  getPositionAt(o) { const before = this.text.slice(0, o).split('\n'); return { lineNumber: before.length, column: before[before.length - 1].length + 1 }; }
  getValueInRange(r) { return this.text.slice(this.getOffsetAt(r.getStartPosition()), this.getOffsetAt(r.getEndPosition())); }
  pushStackElement() { this.stack++; }
  onDidChangeContent(fn) { this.listeners.push(fn); return { dispose() {} }; }
  pushEditOperations(_sel, ops) {
    const list = ops.map(op => ({ s: this.getOffsetAt({ lineNumber: op.range.startLineNumber, column: op.range.startColumn }), e: this.getOffsetAt({ lineNumber: op.range.endLineNumber, column: op.range.endColumn }), text: op.text }))
      .sort((a, b) => b.s - a.s);
    for (const { s, e, text } of list) {
      this.text = this.text.slice(0, s) + text + this.text.slice(e);
      const delta = text.length - (e - s);
      for (const d of this.decos.values()) {   // NeverGrowsWhenTypingAtEdges
        if (s === e) {                            // insertion: at the start edge it lands before, at the end edge after
          if (s <= d.s) { d.s += delta; d.e += delta; } else if (s < d.e) d.e += delta;
        } else if (e <= d.s) { d.s += delta; d.e += delta; }
        else if (s < d.e) d.e = Math.max(d.s, d.e + delta);
      }
    }
    this.version++;
    for (const fn of this.listeners) fn({});
    return null;
  }
  deltaDecorations(old, add) {
    for (const id of old) this.decos.delete(id);
    return add.map(a => { const id = 'd' + this.nextDeco++; this.decos.set(id, { s: this.getOffsetAt(a.range.getStartPosition()), e: this.getOffsetAt(a.range.getEndPosition()) }); return id; });
  }
  getDecorationRange(id) { const d = this.decos.get(id); return d ? Range.fromPositions(this.getPositionAt(d.s), this.getPositionAt(d.e)) : null; }
}

function renderer() {
  const el = () => ({ textContent: '', innerHTML: '', hidden: false, className: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: {}, dataset: {}, addEventListener() {}, insertAdjacentHTML() {}, focus() {}, querySelector: () => el() });
  const elements = new Map();
  // the Linux port keeps POSIX paths as they are (case-sensitive keys)
  const root = '/home/user/Projekt';
  const ctx = vm.createContext({
    // the highlight waits (up to minutes) for the change to be on screen: such timers must not keep the test alive
    window: { swiftSource: require('../buildtools') }, document: { hidden: false }, console, clearTimeout, URL,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; },
    $: s => { if (!elements.has(s)) elements.set(s, el()); return elements.get(s); }, $$: () => [],
    L: (pl, en) => pl, esc: s => String(s), norm: p => p || '', basename: p => p.split('/').pop(),
    docKey: p => p, S: { root, docs: new Map(), tabs: [], diags: [] }, applyDiagsToDoc() {}, refreshIssueViews() {}, renderIssues() {},
    toast() {}, overlayOpen: () => false, openFile: async () => {}, icon: () => '', fileBadge: () => '', setting: () => undefined,
    api: { on() {}, lspNotify() {}, read: async p => ({ content: ctx.disk.get(p) }) },
    monaco: { Range, editor: { TrackedRangeStickiness: {}, ScrollType: {} } },
    editor: { getModel: () => null, getSelections: () => [], getVisibleRanges: () => [] },
    disk: new Map(),
  });
  const run = s => vm.runInContext(s, ctx);
  run(fs.readFileSync(path.join(__dirname, '../src/lsp.js'), 'utf8'));
  run(fs.readFileSync(path.join(__dirname, '../src/fixit.js'), 'utf8'));
  run('LSP.active = true; LSP.root = S.root');
  const addDoc = (name, text, { open = true } = {}) => {
    const file = root + '/' + name;
    const doc = { kind: 'file', path: file, key: file, model: new Model(text) };
    ctx.S.docs.set(doc.key, doc);
    ctx.disk.set(file, text);
    if (open) { ctx.S.tabs.push(doc.key); ctx.lspOpen(doc); }
    return doc;
  };
  ctx.ensureDoc = async p => ctx.S.docs.get(p) || null;
  return { ctx, run, addDoc, uri: doc => ctx.fileUri(doc.path) };
}

const edit = (uri, sl, sc, el, ec, newText) => ({ [uri]: [{ range: { start: { line: sl, character: sc }, end: { line: el, character: ec } }, newText }] });

test('LSP positions map onto CRLF text and past-the-end characters clamp to the line end', () => {
  const { ctx } = renderer();
  const t = ctx.lineTable('ab\r\ncd\nef');
  assert.equal(ctx.lspOffset(t, { line: 1, character: 1 }), 5);
  assert.equal(ctx.lspOffset(t, { line: 0, character: 9 }), 2);
  assert.equal(ctx.lspOffset(t, { line: 3, character: 0 }), null);
});

test('the smallest edit: replacing load() with try load() inserts exactly `try `', () => {
  const { ctx } = renderer();
  const e = ctx.minimalEdit(10, 16, 'load()', 'try load()');
  assert.deepEqual({ ...e }, { start: 10, end: 10, oldText: '', text: 'try ' });
  const crlf = ctx.commonEnds('a\r\nb', 'a\r\nXb');
  assert.ok(crlf.p !== 2, 'a \\r\\n is never split');
});

test('only quick fixes of this diagnostic are offered, without refactorings or duplicates', () => {
  const { ctx } = renderer();
  const diag = { message: 'Call can throw but is not marked with \'try\'', range: { start: { line: 7, character: 16 }, end: { line: 7, character: 16 } } };
  const other = { ...diag, message: 'Variable was never mutated' };
  const e = { changes: {} };
  const actions = ctx.fixActionsFor(diag, [
    { title: 'Did you mean to use \'try\'?', kind: 'quickfix', edit: e },
    { title: 'Did you mean to use \'try\'?', kind: 'quickfix', edit: e, diagnostics: [diag] },
    { title: 'Extract Method', kind: 'refactor.extract', edit: e },
    { title: 'Add documentation', kind: 'refactor.inline', edit: e },
    { title: 'Replace var with let', kind: 'quickfix', edit: e, diagnostics: [other] },
    { title: 'Run command', kind: 'quickfix', command: { command: 'x' } },
  ]);
  assert.equal(JSON.stringify(actions.map(a => a.title)), JSON.stringify(['Did you mean to use \'try\'?']));
  // the build's lower-case message finds SourceKit's capitalized one
  const found = ctx.matchDiagnostic({ message: 'call can throw but is not marked with \'try\'', line: 8, col: 17 }, [other, diag]);
  assert.equal(found, diag);
});

test('a plan is all or nothing: one file that cannot take its edit leaves every buffer untouched', async () => {
  const { ctx, run, addDoc, uri } = renderer();
  const a = addDoc('Loader.swift', 'func f() throws {\n    let v = load()\n}\n');
  const b = addDoc('Other.swift', 'let x = 1\n');
  b.model.text = 'let x = 2\n'; b.model.version++;    // typed after SourceKit last saw it, not flushed yet
  run('LSP').opened.get(uri(b)).dirty = true;
  const plan = await ctx.planWorkspaceEdit({ changes: { ...edit(uri(a), 1, 12, 1, 18, 'try load()'), ...edit(uri(b), 0, 0, 0, 3, 'var') } });
  assert.equal(plan.ok, false);
  assert.match(plan.reason, /Other\.swift/);
  assert.equal(a.model.getValue(), 'func f() throws {\n    let v = load()\n}\n');
  const outside = await ctx.planWorkspaceEdit({ changes: edit('file:///home/user/Elsewhere/X.swift', 0, 0, 0, 0, 'x') });
  assert.equal(outside.ok, false);
  const fileOps = await ctx.planWorkspaceEdit({ documentChanges: [{ kind: 'create', uri: 'file:///home/user/Projekt/New.swift' }] });
  assert.equal(fileOps.ok, false);
});

test('apply is one undo step per file, refuses a stale plan, and Undo keeps later manual edits', async () => {
  const { ctx, run, addDoc, uri } = renderer();
  const doc = addDoc('Loader.swift', 'struct A {}\nfunc f() throws {\n    let v = load()\n    print(v)\n}\n');
  const plan = await ctx.planWorkspaceEdit({ changes: edit(uri(doc), 2, 12, 2, 18, 'try load()') });
  assert.equal(plan.ok, true);
  assert.equal(JSON.stringify(plan.files[0].edits.map(e => [e.oldText, e.text, e.line])), JSON.stringify([['', 'try ', 3]]));
  // text changed after the preview: nothing is applied
  doc.model.pushEditOperations([], [{ range: new Range(1, 12, 1, 12), text: ' ' }]);
  assert.equal(run('planStale')(plan), true);
  assert.equal(ctx.applyEditPlan(plan).ok, false);
  doc.model.pushEditOperations([], [{ range: new Range(1, 12, 1, 13), text: '' }]);
  ctx.lspFlush(doc);
  const fresh = await ctx.planWorkspaceEdit({ changes: edit(uri(doc), 2, 12, 2, 18, 'try load()') });
  const stackBefore = doc.model.stack;
  const done = ctx.applyEditPlan(fresh);
  assert.equal(done.ok, true);
  assert.equal(doc.model.stack - stackBefore, 2, 'a stack element before and after: Ctrl+Z undoes exactly the fix');
  assert.equal(doc.model.getValue(), 'struct A {}\nfunc f() throws {\n    let v = try load()\n    print(v)\n}\n');
  // the user keeps editing elsewhere, then presses Undo on the result card
  doc.model.pushEditOperations([], [{ range: new Range(4, 13, 4, 13), text: ' // checked' }]);
  run('FIX').result = { ...done, verify: { doc, anchor: 'none' }, state: 'fixed' };
  ctx.undoFix(run('FIX').result);
  assert.equal(doc.model.getValue(), 'struct A {}\nfunc f() throws {\n    let v = load()\n    print(v) // checked\n}\n');
  assert.equal(run('FIX').result.undone, true);
});

test('Undo refuses when the fixed text itself was edited by hand', async () => {
  const { ctx, run, addDoc, uri } = renderer();
  const doc = addDoc('Main.swift', 'var n = 1\nprint(n)\n');
  const plan = await ctx.planWorkspaceEdit({ changes: edit(uri(doc), 0, 0, 0, 3, 'let') });
  const done = ctx.applyEditPlan(plan);
  assert.equal(doc.model.getValue(), 'let n = 1\nprint(n)\n');
  doc.model.pushEditOperations([], [{ range: new Range(1, 2, 1, 3), text: 'E' }]);   // "lEt"
  run('FIX').result = { ...done, verify: { doc, anchor: 'none' }, state: 'fixed' };
  ctx.undoFix(run('FIX').result);
  assert.equal(doc.model.getValue(), 'lEt n = 1\nprint(n)\n');
  assert.notEqual(run('FIX').result.undone, true);
});

test('server edits (workspace/applyEdit) report applied only when the buffers changed', async () => {
  const { ctx, addDoc, uri } = renderer();
  const doc = addDoc('Shape.swift', 'struct Square: Shape {}\n');
  const ok = await ctx.applyLspWorkspaceEdit({ changes: edit(uri(doc), 0, 22, 0, 22, '\n    func area() -> Double { 0 }\n') });
  assert.deepEqual({ ...ok }, { applied: true });
  assert.match(doc.model.getValue(), /func area/);
  const bad = await ctx.applyLspWorkspaceEdit({ changes: edit(uri(doc), 40, 0, 40, 0, 'x') });
  assert.equal(bad.applied, false);
  assert.ok(bad.failureReason);
});

test('main process answers workspace/applyEdit after the renderer, not before', async () => {
  const { context } = require('./build-harness');
  const written = [], sent = [];
  vm.runInContext('win = fakeWin; lsp = fakeLsp', Object.assign(context, {
    fakeWin: { isDestroyed: () => false, webContents: { send: (ch, payload) => sent.push(payload) } },
    fakeLsp: { proc: { exitCode: null, stdin: { write: s => written.push(JSON.parse(s.slice(s.indexOf('\r\n\r\n') + 4))) } }, buf: Buffer.alloc(0), pending: new Map() },
  }));
  const state = vm.runInContext('lsp', context);
  const msg = JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'workspace/applyEdit', params: { edit: { changes: {} } } });
  context.onLspData(state, Buffer.from(`Content-Length: ${Buffer.byteLength(msg)}\r\n\r\n${msg}`));
  await new Promise(r => setTimeout(r, 20));
  assert.equal(written.length, 0, 'no answer before the editor confirms');
  assert.equal(sent[0].method, 'swiftcode/applyEdit');
  vm.runInContext(`applyEditWaiters.get(${sent[0].requestId})({ applied: false, failureReason: 'changed' })`, context);
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(written[0], { jsonrpc: '2.0', id: 7, result: { applied: false, failureReason: 'changed' } });
  vm.runInContext('win = null; lsp = null', context);
});
