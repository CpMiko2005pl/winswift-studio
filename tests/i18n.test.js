'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '../src');
const LANGS = ['de', 'uk', 'ru', 'es', 'fr', 'it', 'pt'];
// texts that stay as they are in every language (product names, line-ending names)
const SAME = new Set(['WinSwift Studio', 'macOS / Unix (LF)', 'Windows (CRLF)']);

function page(lang) {
  const ctx = vm.createContext({
    navigator: { language: lang }, localStorage: { getItem: () => null, setItem() {} },
    document: { documentElement: {} },
  });
  for (const file of ['i18n.js', 'i18n/keys.js', `i18n/${lang}.js`].concat(lang === 'pl' ? ['i18n/pl-code.js'] : [])) {
    if (fs.existsSync(path.join(SRC, file))) vm.runInContext(fs.readFileSync(path.join(SRC, file), 'utf8'), ctx);
  }
  return ctx;
}

const keys = page('en');
const KEYS = vm.runInContext('I18N_KEYS', keys);
const placeholders = s => (s.match(/\{\d\}/g) || []).sort();
const tags = s => (s.match(/<\/?(kbd|code|b)>/g) || []).sort().join();

test('every language translates every key, keeping {n} placeholders and markup', () => {
  for (const lang of LANGS) {
    const src = fs.readFileSync(path.join(SRC, `i18n/${lang}.js`), 'utf8');
    const ctx = { entries: {} };
    vm.createContext(ctx);
    vm.runInContext(`var i18nAdd = (l, e) => Object.assign(entries, e);` + src, ctx);
    KEYS.forEach((en, i) => {
      if (SAME.has(en)) return;
      const t = ctx.entries[i];
      assert.ok(typeof t === 'string' && t, `${lang}: key ${i} "${en}" is not translated`);
      // "file{1}" plural suffixes may be dropped, every other placeholder must stay
      const need = placeholders(en).filter(p => !(new RegExp(`\\w\\${p.slice(0, -1)}\\}`).test(en) && p !== '{0}'));
      for (const p of need) assert.ok(t.includes(p), `${lang}: key ${i} lost ${p}: ${t}`);
      for (const p of placeholders(t)) assert.ok(en.includes(p), `${lang}: key ${i} has an extra ${p}`);
      assert.equal(tags(t), tags(en), `${lang}: key ${i} markup differs`);
    });
    for (const k of Object.keys(ctx.entries)) assert.ok(+k < KEYS.length, `${lang}: unknown key ${k}`);
  }
});

test('tr and L translate plain texts, templates and texts with spaces around them', () => {
  const de = page('de');
  const run = s => vm.runInContext(s, de);
  assert.equal(run(`tr('File')`), 'Datei');
  assert.equal(run(`tr('Line 12')`), 'Zeile 12');
  assert.equal(run(`tr('Building FixDemo…')`), 'Baue FixDemo…');
  assert.equal(run(`tr('Language: Deutsch (de). Available: ')`), 'Sprache: Deutsch (de). Verfügbar: ');
  assert.equal(run(`L('Plik', 'File')`), 'Datei');
  assert.equal(run(`tr('Something nobody translated')`), 'Something nobody translated');
  const pl = page('pl');
  assert.equal(vm.runInContext(`L('Plik', 'File')`, pl), 'Plik');
  assert.equal(vm.runInContext(`tr('File')`, pl), 'Plik');
  const en = page('en');
  assert.equal(vm.runInContext(`L('Plik', 'File')`, en), 'File');
});

test('the language follows Windows until one is chosen', () => {
  assert.equal(vm.runInContext('I18N.lang', page('uk-UA')), 'uk');
  assert.equal(vm.runInContext('I18N.lang', page('ja')), 'en');
  assert.equal(vm.runInContext('I18N.monacoNls', page('fr')), 'vs/nls.messages.fr');
  assert.equal(vm.runInContext('I18N.monacoNls', page('pt')), null);
});
