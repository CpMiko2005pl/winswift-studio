'use strict';
// Xcode-style placeholders: completion snippets become <#token#>s, defaults that are real code stay plain text.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/placeholders.js'), 'utf8'), ctx);
const xp = (s, o) => ctx.xcodePlaceholders(s, o);

test('SourceKit argument placeholders become tokens', () => {
  assert.equal(xp('load(from: ${1:String})'), 'load(from: ${1:<#String#>})');
  assert.equal(xp('grow(by: ${1:Int}, twice: ${2:Bool})'), 'grow(by: ${1:<#Int#>}, twice: ${2:<#Bool#>})');
  assert.equal(xp('map(${1:(Int) throws -> T})'), 'map(${1:<#(Int) throws -> T#>})');
});

test('empty, final and already-token placeholders, nesting and escapes are kept intact', () => {
  assert.equal(xp('print(${0})'), 'print(${0})');
  assert.equal(xp('f(${1:<#x#>})'), 'f(${1:<#x#>})');
  assert.equal(xp('func ${1:name}() ${3:-> ${4:Type} }{\n\t${0}\n}'), 'func ${1:<#name#>}() ${3:-> ${4:<#Type#>} }{\n\t${0}\n}');
  assert.equal(xp('a \\${1:not} ${1:x\\}y}'), 'a \\${1:not} ${1:<#x\\}y#>}');
  assert.equal(xp('broken ${1:open'), 'broken ${1:open');
  assert.equal(xp('plain text'), 'plain text');
});

test('local snippets keep real code defaults as text', () => {
  const keep = /^(return|break|print\(error\)|\d+)$/;
  assert.equal(xp('guard ${1:condition} else {\n\t${2:return}\n}', { keep }), 'guard ${1:<#condition#>} else {\n\t${2:return}\n}');
  assert.equal(xp('for ${1:i} in ${2:0}..<${3:10} {', { keep }), 'for ${1:<#i#>} in ${2:0}..<${3:10} {');
});

test('tokens on a line are found with Monaco columns', () => {
  const model = { getLineContent: () => '_ = f(a: <#Int#>, b: <#Bool#>) // <#x' };
  assert.equal(JSON.stringify(ctx.placeholdersOnLine(model, 1)), JSON.stringify([{ start: 10, end: 17 }, { start: 22, end: 30 }]));
});
