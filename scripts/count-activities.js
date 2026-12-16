'use strict';
/** How many numbered activities (1.1, 1.2 ...) each chapter has: counted from the chapter pages. Run: node scripts/count-activities.js */
const fs = require('fs');
const path = require('path');

// the chapters list their activities as { num: '1.1', title: '...' }; Class 11 and 12 pages also use labels such as 'A3', 'Ex 5.8' or '§5.9'
function scan(html, numPattern) {
  const set = new Set();
  const re = new RegExp('num\\s*:\\s*[\'"](' + numPattern + ')[\'"]([^}]{0,160})', 'g');
  for (const x of html.matchAll(re)) {
    const t = /title\s*:\s*['"]([^'"]+)/.exec(x[2]);
    set.add(x[1] + '|' + (t ? t[1] : ''));
  }
  return set.size;
}

/** a few pages build the list another way: act('6.1', ...) calls, an ACT_DEF = [['5.1', ...], ...] table, or ACTS = [{ id: 'A1', ... }, ...] */
function other(html) {
  const calls = new Set([...html.matchAll(/\bact\(\s*['"]([^'"]+)['"]/g)].map((x) => x[1])).size;
  if (calls) return calls;
  const block = (name) => {
    const i = html.search(new RegExp('\\b' + name + '\\s*=\\s*\\['));
    if (i < 0) return '';
    const j = html.indexOf('];', i);
    return html.slice(i, j < 0 ? i + 6000 : j);
  };
  const def = block('ACT_DEF');
  if (def) return (def.match(/\[\s*['"]/g) || []).length;
  let best = 0;                                                  // "let ACTS=[];" comes first and is empty: take the longest list
  for (const m of html.matchAll(/\bACTS\s*=\s*\[/g)) {
    const j = html.indexOf('];', m.index), b = html.slice(m.index, j < 0 ? m.index + 6000 : j);
    best = Math.max(best, new Set([...b.matchAll(/\bid\s*:\s*['"]([^'"]+)['"]/g)].map((x) => x[1])).size);
  }
  return best;
}


/** Maths pages: the list is an array literal (ACTS = [['Lockers', fn], ...] or [{...}, ...]); count its top-level items, skipping strings and nested brackets */
function listItems(html) {
  let best = 0;
  for (const m of html.matchAll(/\b(?:ACTS|ACTIVITIES|activities|ACT_LIST)\s*=\s*\[/g)) {
    let depth = 1, items = 0, started = false, q = '', i = m.index + m[0].length;
    for (; i < html.length && depth > 0; i++) {
      const ch = html[i];
      if (q) { if (ch === '\\') i++; else if (ch === q) q = ''; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { q = ch; started = true; continue; }
      if (ch === '[' || ch === '{' || ch === '(') { depth++; started = true; continue; }
      if (ch === ']' || ch === '}' || ch === ')') { depth--; continue; }
      if (ch === ',' && depth === 1) { items++; started = false; continue; }
      if (!/\s/.test(ch)) started = true;
    }
    if (started) items++;
    if (items < 60) best = Math.max(best, items);
  }
  return best;
}

/** other Maths pages add each activity with a call: def({...}) or ACT.push({...}) / ACTS.push({...}) */
function pushed(html) {
  const a = (html.match(/^[ \t]*def\(\s*\{/gm) || []).length, b = (html.match(/\bACTS?\.push\(\s*\{/g) || []).length;
  return Math.max(a, b);
}

function countIn(html, senior) {
  const numeric = scan(html, '\\d+\\.\\d+'), any = scan(html, '[^\'"]{1,12}');
  // Class 11 and 12 pages mix label styles in one list, so the larger count is the true one (checked against the activity buttons on each page)
  return (senior ? Math.max(numeric, any) : numeric || any) || other(html) || listItems(html) || pushed(html);
}

function countAll(contentDir) {
  const out = {};
  for (const c of [6, 7, 8, 9, 10, 11, 12]) {
    const dir = path.join(contentDir, 'Class - ' + c);
    if (!fs.existsSync(dir)) continue;
    for (const d of fs.readdirSync(dir)) {
      const m = /^(Chapter|Maths) - (\d+)$/.exec(d), f = m && path.join(dir, d, 'index.html');
      if (m && fs.existsSync(f)) (out[c] = out[c] || {})[(m[1] === 'Maths' ? 100 : 0) + Number(m[2])] = countIn(fs.readFileSync(f, 'utf8'), c >= 11);   // Maths - K is chapter 100 + K
    }
  }
  return out;
}

module.exports = { countAll, countIn };
if (require.main === module) {
  const content = path.join(__dirname, '..', 'content'), out = countAll(content);
  fs.writeFileSync(path.join(content, 'activities.json'), JSON.stringify(out));
  const total = Object.values(out).reduce((a, c) => a + Object.values(c).reduce((x, y) => x + y, 0), 0);
  console.log('activities.json written: ' + total + ' activities');
}
