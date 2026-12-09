'use strict';
(() => {
// Source rewriting and resource checks shared by the build (main.js) and SwiftCode's tests.

// Apple-only spellings that have to change to build on Windows (line numbers are kept).
const APPLE_IMPORTS = /^([ \t]*(?:@preconcurrency\s+|@_exported\s+)?import\s+)(UIKit|Combine|CoreLocation|CoreLocationUI|MapKit|AVFoundation|PhotosUI|SwiftData|UniformTypeIdentifiers|Charts)\b/gm;

// @objc / @objc(name) / @objcMembers: Swift on Windows has no Objective-C runtime and rejects them
const OBJC_ATTR = /@objc(?:Members)?\b(?:[ \t]*\([^)\n]*\))?/g;

// Keep offsets in the user's source. Swift synthesizes Codable in an extension in the same file.
function rewriteModels(src) {
  const names = [];
  const mask = codeMask(src);
  const code = src.replace(/@Model\b(?=\s+(?:(?:final|public|internal|private|fileprivate|open)\s+)*class\s+(\w+))/g, (attr, name, at) => {
    if (!mask[at]) return attr;
    names.push(name);
    return ' '.repeat(attr.length);
  });
  return code + names.map(name => '\nextension ' + name + ': PersistentModel {}\n').join('');
}

function rewriteForWindows(src, state) {
  let out = replaceInCode(rewriteModels(src), APPLE_IMPORTS, (_m, prefix) => prefix + 'SwiftUI');
  // macOS: Apple's Foundation validates the key paths inside #Predicate and stops the app on key paths to stored
  // properties of plain classes (SwiftData's real @Model makes them computed). The runtime builds the same
  // Predicate type from an ordinary closure instead.
  if (typeof process !== 'undefined' && process.platform === 'darwin') {
    out = replaceInCode(out, /#Predicate\s*(?:<\s*([\w.]+)\s*>)?(?=\s*\{)/g, (_m, type) => type ? `_wsPredicate(${type}.self)` : '_wsPredicate()');
  }
  // no Objective-C runtime: #selector(Foo.bar) becomes a plain Selector value
  out = replaceInCode(out, /#selector\(\s*([^()]*(?:\([^()]*\))?[^()]*)\)/g, (_m, s) => `Selector("${s.replace(/"/g, '')}")`);
  // …and the attributes go, replaced by spaces so lines and columns of the issues stay where they were
  out = replaceInCode(out, OBJC_ATTR, m => ' '.repeat(m.length));
  // Swift can only override in an extension through Objective-C. `extension UIWindow { override func motionEnded… }`
  // (the shake recipe) therefore becomes a UIWindow subclass that SwiftCode installs as the app's window.
  const re = /\bextension\s+(UIWindow|UIResponder)\b[^{]*\{/g;
  let mask = codeMask(out);
  let m;
  while ((m = re.exec(out))) {
    if (!mask[m.index]) continue;
    const open = m.index + m[0].length - 1;
    const close = matchingBrace(out, open);
    if (close < 0) break;
    const body = out.slice(open + 1, close);
    if (![...body.matchAll(/\boverride\b/g)].some(token => mask[open + 1 + token.index])) { re.lastIndex = close; continue; }
    const name = `__SwiftCodeWindow${state.windowClasses.length + 1}`;
    const parent = state.windowClasses[state.windowClasses.length - 1] || 'UIWindow';
    state.windowClasses.push(name);
    const header = `open class ${name}: ${parent} {`;
    out = out.slice(0, m.index) + header + out.slice(open + 1);
    mask = codeMask(out);
    re.lastIndex = m.index + header.length;
  }
  return out;
}

/** End (exclusive) of the one-line string literal starting at `start`, stepping over \(interpolations("with strings")). */
function stringEnd(src, start) {
  let j = start + 1;
  while (j < src.length && src[j] !== '"' && src[j] !== '\n') {
    if (src[j] === '\\' && src[j + 1] === '(') {
      let depth = 0;
      for (j += 1; j < src.length && src[j] !== '\n'; j++) {
        if (src[j] === '"') { j = stringEnd(src, j) - 1; continue; }
        if (src[j] === '(') depth++;
        else if (src[j] === ')' && --depth === 0) break;
      }
      j++;
      continue;
    }
    if (src[j] === '\\') j++;
    j++;
  }
  return Math.min(j + 1, src.length);
}

/**
 * If a string literal or a comment starts at `i`, the index just after it; otherwise -1.
 * Handles "…" (with \(interpolations("…"))), """…""", raw #"…"# strings, line comments and nested block comments.
 */
function literalEnd(src, i) {
  const c = src[i];
  if (c === '#') {
    // raw string: #"…"#, ##"…"##, #"""…"""#
    let h = 0;
    while (src[i + h] === '#') h++;
    if (src[i + h] !== '"') return -1;
    const multi = src.startsWith('"""', i + h);
    const close = (multi ? '"""' : '"') + '#'.repeat(h);
    const e = src.indexOf(close, i + h + (multi ? 3 : 1));
    return e < 0 ? src.length : e + close.length;
  }
  if (src.startsWith('"""', i)) {
    let j = i + 3;
    while (j < src.length) {
      if (src[j] === '\\') { j += 2; continue; }
      if (src.startsWith('"""', j)) return j + 3;
      j++;
    }
    return src.length;
  }
  if (c === '"') return stringEnd(src, i);
  if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); return e < 0 ? src.length : e; }
  if (c === '/' && src[i + 1] === '*') {
    // Swift block comments nest
    let depth = 1, j = i + 2;
    while (j < src.length && depth > 0) {
      if (src[j] === '/' && src[j + 1] === '*') { depth++; j += 2; }
      else if (src[j] === '*' && src[j + 1] === '/') { depth--; j += 2; }
      else j++;
    }
    return j;
  }
  return -1;
}

/** Per character: 1 = code, 0 = inside a string literal or a comment. */
function codeMask(src) {
  const mask = new Uint8Array(src.length);
  let i = 0;
  while (i < src.length) {
    const end = (src[i] === '"' || src[i] === '/' || src[i] === '#') ? literalEnd(src, i) : -1;
    if (end > i) { i = end; continue; }
    mask[i] = 1;
    i++;
  }
  return mask;
}

/** Runs a regex replacement only on code — string literals ("…", """…""") and comments are left as they are. */
function replaceInCode(src, re, fn) {
  let out = '', code = '', i = 0;
  const flush = () => { out += code.replace(re, fn); code = ''; };
  while (i < src.length) {
    const c = src[i];
    const end = (c === '"' || c === '/' || c === '#') ? literalEnd(src, i) : -1;
    if (end <= i) { code += c; i++; continue; }
    flush();
    out += src.slice(i, end);
    i = end;
  }
  flush();
  return out;
}

function matchingBrace(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    const end = (c === '"' || c === '/' || c === '#') ? literalEnd(src, i) : -1;
    if (end > i) { i = end - 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}


/** Parses an old-style .strings file; throws { line, message } like plutil would complain. */
function parseStrings(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let i = 0;
  const out = {};
  const lineAt = k => text.slice(0, k).split('\n').length;
  const fail = msg => { const e = new Error(msg); e.line = lineAt(i); throw e; };
  const skip = () => {
    for (;;) {
      while (i < text.length && /\s/.test(text[i])) i++;
      if (text.startsWith('//', i)) { while (i < text.length && text[i] !== '\n') i++; continue; }
      if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i + 2); if (e < 0) fail('Unterminated comment'); i = e + 2; continue; }
      break;
    }
  };
  const str = () => {
    if (text[i] === '"') {
      i++;
      let s = '';
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\') { i++; const c = text[i]; s += c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c; i++; continue; }
        s += text[i++];
      }
      if (i >= text.length) fail('Unterminated string (missing closing ")');
      i++;
      return s;
    }
    const m = /^[A-Za-z0-9_.$:\/-]+/.exec(text.slice(i));
    if (!m) fail(`Unexpected character '${text[i] === '“' || text[i] === '”' ? text[i] + "' (typographic quote — use straight quotes \")" : text[i] + "'"}`);
    i += m[0].length;
    return m[0];
  };
  skip();
  while (i < text.length) {
    const key = str();
    skip();
    if (text[i] === ';') { out[key] = key; i++; skip(); continue; }
    if (text[i] !== '=') fail(`Expected '=' after key "${key}"`);
    i++; skip();
    const value = str();
    const at = i;
    skip();
    if (text[i] !== ';') { i = at; fail(`Missing ';' after "${key}" = "${value}"`); }
    i++;
    out[key] = value;
    skip();
  }
  return out;
}


/** Blank out `#Preview { … }` blocks (keeping newlines so line numbers stay put) and return their bodies. */
function stripPreviews(src) {
  const chars = src.split('');
  const previews = [];
  const re = /#Preview\b/g;
  // a commented-out `// #Preview { … }` (or one inside a string) must stay as it is: blanking from there
  // to some later `}` would cut real code out of the file
  const inCode = codeMask(src);
  let m;
  while ((m = re.exec(src))) {
    if (!inCode[m.index]) continue;
    let i = m.index + m[0].length;
    const skipWs = () => { while (i < src.length && /\s/.test(src[i])) i++; };
    const matchBlock = (open, close) => {
      let depth = 0;
      for (; i < src.length; i++) {
        const c = src[i];
        // strings ("…", """…""", #"…"#) and comments don't count
        const end = (c === '"' || c === '/' || c === '#') ? literalEnd(src, i) : -1;
        if (end > i) { i = end - 1; continue; }
        if (c === open) depth++;
        else if (c === close) { depth--; if (depth === 0) { i++; return true; } }
      }
      return false;
    };
    skipWs();
    let title = null;
    if (src[i] === '(') {
      const s = i;
      if (!matchBlock('(', ')')) continue;
      const t = src.slice(s, i).match(/^\(\s*"([^"]*)"/);
      if (t) title = t[1];
      skipWs();
    }
    if (src[i] !== '{') continue;
    const bodyStart = i;
    if (!matchBlock('{', '}')) continue;
    const body = src.slice(bodyStart + 1, i - 1);
    previews.push({ title, body, line: src.slice(0, m.index).split('\n').length, endLine: src.slice(0, i).split('\n').length });
    for (let k = m.index; k < i; k++) if (chars[k] !== '\n' && chars[k] !== '\r') chars[k] = ' ';
    re.lastIndex = i;
  }
  return { code: chars.join(''), previews };
}

const api = { stripPreviews, rewriteModels, rewriteForWindows, matchingBrace, replaceInCode, parseStrings, codeMask, literalEnd };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else window.swiftSource = api;
})();
