'use strict';
// The UI language (Settings ▸ General ▸ Language). Loaded before every other script.
//  • L('polski', 'English') — the app's texts: Polish and English are written in place, other languages come from the
//    dictionaries in i18n/<lang>.js, keyed by the English text. `${…}` parts are matched as {0}, {1}… in the keys.
//  • tr('English') — the same lookup for texts that only exist in English (menus, labels, the static page).
//  • Text the page shows in English is translated as it appears (MutationObserver), except where it is the user's own
//    content: code, file names, console output, the canvas, symbols, documentation.
// A missing translation shows the English text.

const UI_LANGS = [
  ['pl', 'Polski', 'pl-PL'], ['en', 'English', 'en-US'], ['de', 'Deutsch', 'de-DE'], ['uk', 'Українська', 'uk-UA'], ['ru', 'Русский', 'ru-RU'],
  ['es', 'Español', 'es-ES'], ['fr', 'Français', 'fr-FR'], ['it', 'Italiano', 'it-IT'], ['pt', 'Português', 'pt-BR'],
];
// Monaco ships its own texts (find widget, context menu…) for these
const MONACO_NLS = new Set(['de', 'es', 'fr', 'it', 'ru']);

const I18N = (() => {
  let saved = 'auto';
  try { saved = localStorage.getItem('winswift.lang') || 'auto'; } catch {}
  const known = UI_LANGS.map(l => l[0]);
  const system = (navigator.language || 'en').toLowerCase().slice(0, 2);
  const lang = known.includes(saved) ? saved : known.includes(system) ? system : 'en';
  return {
    choice: known.includes(saved) ? saved : 'auto', lang,
    locale: UI_LANGS.find(l => l[0] === lang)[2],
    monacoNls: MONACO_NLS.has(lang) ? 'vs/nls.messages.' + lang : null,
    dict: {}, templates: [], misses: new Set(), record: false,
  };
})();
const PL = I18N.lang === 'pl';
if (document.documentElement) document.documentElement.lang = I18N.lang;

/** i18n/<lang>.js: i18nAdd('de', { 'English text': 'Deutscher Text', 'Line {0}': 'Zeile {0}' }) */
function i18nAdd(lang, entries) {
  if (lang !== I18N.lang) return;
  for (let [k, v] of Object.entries(entries)) {
    // the files key by the index in i18n/keys.js
    if (/^\d+$/.test(k) && typeof I18N_KEYS !== 'undefined') k = I18N_KEYS[+k];
    if (!k || v == null) continue;
    if (/\{\d\}/.test(k)) {
      const names = [];
      const re = new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\d)\}/g, (_, n) => { names.push(+n); return '([\\s\\S]+?)'; }) + '$');
      I18N.templates.push({ re, names, value: v });
    } else I18N.dict[k] = v;
  }
}

/** The English text in the UI language (the English text itself when there is no translation). */
function tr(en) {
  if (I18N.lang === 'en' || typeof en !== 'string' || !en) return en;
  // 'Available: ' → the key 'Available:' with the spaces put back
  const core = en.trim();
  if (core !== en && core) { const t = tr(core); return t === core ? en : en.replace(core, () => t); }
  const hit = I18N.dict[en];
  if (hit != null) return hit;
  for (const t of I18N.templates) {
    const m = t.re.exec(en);
    if (m) return t.value.replace(/\{(\d)\}/g, (_, n) => { const i = t.names.indexOf(+n); return i < 0 ? '' : m[i + 1]; });
  }
  if (I18N.record) I18N.misses.add(en);
  return en;
}

// macOS: the texts say Mac where they say PC (the Polish ones say "komputer")
const I18N_MAC = /Mac/i.test(navigator.platform || navigator.userAgent || '');
function L(pl, en) {
  if (I18N.lang === 'pl') return pl;
  const t = tr(en);
  return I18N_MAC && typeof t === 'string' ? t.replace(/\bPC(s?)\b/g, 'Mac$1') : t;
}

/** Native menus: every label in the UI language. */
function trMenu(items) {
  return (items || []).map(it => (it && typeof it === 'object' ? { ...it, label: it.label != null ? tr(it.label) : it.label, submenu: it.submenu ? trMenu(it.submenu) : it.submenu } : it));
}
function popupMenu(items, x, y) { return api.popupMenu(trMenu(items), x, y); }

// ------------------------------------------------------------------ the page

// the user's own content: never translated
const I18N_SKIP = '.monaco-editor, .monaco-diff-editor, #console-out, #tree, #symbol-list, #find-results, #git-list, #git-output, #tabbar, #jb-path, #jb-suggest, '
  + '#cv-body, #cv-tabs, #var-tree, #debug-nav, #bp-nav, #bookmark-list, #recent-list, #qo-list, #lib-list, #lib-detail, #insp-help, #scheme-name, #tb-project-name, '
  + '#fix-diffs, #fix-options, #fix-issue-pick, #compare-editor, input, textarea, [contenteditable], [data-no-i18n], code, pre, kbd';

// …but the app's own empty-state messages inside those regions are translated (No Variables, No Matches…)
const I18N_EMPTY = '.nav-empty, .recent-empty, .var-tree > .placeholder';

const I18N_SET = new WeakMap();   // node → the text we put there (so our own change is not translated again)

function i18nText(node) {
  const v = node.nodeValue;
  if (!v || I18N_SET.get(node) === v) return;
  const key = v.trim();
  if (key.length < 2 || !/[A-Za-z]/.test(key)) return;
  const parent = node.parentElement;
  if (!parent || (parent.closest(I18N_SKIP) && !parent.closest(I18N_EMPTY))) return;
  const t = tr(key);
  if (t === key) return;
  const out = v.replace(key, () => t);
  I18N_SET.set(node, out);
  node.nodeValue = out;
}

function i18nAttrs(el) {
  for (const a of ['placeholder', 'title']) {
    const v = el.getAttribute(a);
    if (!v || !/[A-Za-z]/.test(v)) continue;
    const mark = 'i18n' + a;
    if (el[mark] === v) continue;
    if (a === 'placeholder' ? el.closest(I18N_SKIP.replace(', input, textarea', '')) : el.closest(I18N_SKIP)) continue;
    const t = tr(v);
    if (t !== v) { el[mark] = t; el.setAttribute(a, t); }
  }
}

function i18nTree(root) {
  if (root.nodeType === 3) { i18nText(root); return; }
  if (root.nodeType !== 1) return;
  if (root.closest?.(I18N_SKIP.replace(', input, textarea', ''))) { i18nEmpty(root); return; }
  if (root.hasAttribute('placeholder') || root.hasAttribute('title')) i18nAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n => (n.nodeType === 1 && n.matches(I18N_SKIP.replace(', input, textarea', '')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) i18nText(n);
    else if (n.hasAttribute('placeholder') || n.hasAttribute('title')) i18nAttrs(n);
  }
  i18nEmpty(root);
}

function i18nEmpty(root) {
  const hits = root.matches?.(I18N_EMPTY) ? [root] : root.closest?.(I18N_EMPTY) ? [root.closest(I18N_EMPTY)] : [...(root.querySelectorAll?.(I18N_EMPTY) || [])];
  for (const el of hits) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) i18nText(n);
  }
}

if (I18N.lang !== 'en' && typeof MutationObserver === 'function') {
  const start = () => {
    i18nTree(document.body);
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'childList') for (const n of r.addedNodes) i18nTree(n);
        else if (r.type === 'characterData') i18nText(r.target);
        else if (r.type === 'attributes') i18nAttrs(r.target);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title'] });
  };
  // after every script: the dictionary (i18n/<lang>.js) is written in right after this file
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}

/** Settings ▸ General ▸ Language: remembered for the next start (the page is built in one language). */
function setUiLanguage(choice) {
  try { localStorage.setItem('winswift.lang', choice); } catch {}
}
