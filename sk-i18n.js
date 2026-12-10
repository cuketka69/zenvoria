'use strict';
/* Slovenský slovník (i18n/sk.json: { "český text": "slovenský text" }) pro zenvoria.sk.
   Doplňuje ruční páry v server.js (HOME_/DEFERRED_/JS_SK_TRANSLATIONS), které běží dřív.
   - JS: nahrazuje jen uvnitř řetězců a šablon (AST přes acorn), nikdy v názvech proměnných.
   - HTML: nahrazuje mimo <script> a <style>.
   - API odpovědi: přeloží řetězec, který se se slovníkovým klíčem shoduje celý
     (chybové hlášky, upozornění, názvy služeb).
   Klíč se nahrazuje jen jako celé slovo/fráze (ne uprostřed jiného slova) a mezery v klíči
   odpovídají libovolným bílým znakům (texty v HTML bývají zalomené). */
const fs = require('fs');
const path = require('path');

const DICT_FILE = path.join(__dirname, 'i18n', 'sk.json');
let DICT = new Map();
let RE = null;

function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function norm(s) { return String(s).replace(/\s+/g, ' '); }

function load(file = DICT_FILE) {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { raw = {}; }
  DICT = new Map();
  for (const [cz, sk] of Object.entries(raw)) {
    if (typeof sk !== 'string' || !cz.trim() || cz === sk) continue;
    DICT.set(norm(cz), sk);
  }
  const keys = [...DICT.keys()].sort((a, b) => b.length - a.length);
  RE = keys.length
    ? new RegExp('(?<![\\p{L}\\p{N}])(?:' + keys.map((k) => escRe(k).replace(/ /g, '\\s+')).join('|') + ')(?![\\p{L}\\p{N}])', 'gu')
    : null;
  return DICT.size;
}

/* nahradí výskyty klíčů v textu; quote = znak, který v náhradě nesmí zůstat neescapovaný */
function replaceText(text, escapeFn) {
  if (!RE || !text) return text;
  return text.replace(RE, (m) => {
    const sk = DICT.get(norm(m));
    if (sk == null) return m;
    return escapeFn ? escapeFn(sk) : sk;
  });
}

function translateJs(src) {
  if (!RE) return src;
  let acorn;
  try { acorn = require('acorn'); } catch (e) { return src; }
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true }); } catch (e) { return src; }
  const edits = [];
  (function walk(n) {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'Literal' && typeof n.value === 'string' && n.raw && n.raw.length >= 2) {
      const q = n.raw[0];
      const inner = n.raw.slice(1, -1);
      const out = replaceText(inner, (sk) => sk.replace(/\\/g, '\\\\').split(q).join('\\' + q).replace(/\n/g, '\\n'));
      if (out !== inner) edits.push([n.start + 1, n.end - 1, out]);
    } else if (n.type === 'TemplateElement') {
      const raw = src.slice(n.start, n.end);
      const out = replaceText(raw, (sk) => sk.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${'));
      if (out !== raw) edits.push([n.start, n.end, out]);
    }
    // regulární výrazy a klíče objektů nepřekládáme
    if (n.type === 'Property' && n.key && n.key.type === 'Literal' && !n.computed) { walk(n.value); return; }
    for (const k in n) {
      if (k === 'regex') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v);
    }
  })(ast);
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [s, e, t] of edits) out = out.slice(0, s) + t + out.slice(e);
  return out;
}

function translateHtml(html) {
  if (!RE) return html;
  const esc = (sk) => sk.replace(/"/g, '&quot;');
  return html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>)/i)
    .map((part, i) => (i % 2 ? part : replaceText(part, esc)))
    .join('');
}

/* přesná shoda celého řetězce (případně „klíč: detail“) — pro JSON odpovědi API */
function translateString(s) {
  if (typeof s !== 'string' || !DICT.size) return s;
  const hit = DICT.get(norm(s));
  if (hit != null) return hit;
  const i = s.indexOf(': ');
  if (i > 0) {
    const head = DICT.get(norm(s.slice(0, i + 1))) || DICT.get(norm(s.slice(0, i + 2)));
    if (head != null) return head.replace(/\s*$/, '') + ' ' + s.slice(i + 2);
  }
  return s;
}
function translateValue(v, depth = 0) {
  if (depth > 12 || v == null) return v;
  if (typeof v === 'string') return translateString(v);
  if (Array.isArray(v)) return v.map((x) => translateValue(x, depth + 1));
  if (typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) out[k] = translateValue(v[k], depth + 1);
    return out;
  }
  return v;
}

load();
module.exports = { load, translateJs, translateHtml, translateString, translateValue, size: () => DICT.size };
