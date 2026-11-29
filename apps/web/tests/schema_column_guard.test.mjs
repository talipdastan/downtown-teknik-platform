import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * Şema-sütun koruması: Web (TS) ve Mobil (Dart) kaynaklarındaki literal
 * `.from('tablo').select('a, b')` ve `.insert/update/upsert({ anahtar: ... })`
 * ifadelerindeki düz sütun adlarının supabase/migrations içindeki gerçek
 * şemada bulunduğunu doğrular. (Örn. status_history.note hatasını CI'da yakalar.)
 */
const ROOT = resolve(process.cwd(), '../..');

const tables = new Map();
function addCol(t, c) {
  if (!tables.has(t)) tables.set(t, new Set());
  tables.get(t).add(c.toLowerCase());
}

function splitTop(s) {
  let depth = 0;
  let cur = '';
  const parts = [];
  for (const ch of s) {
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts.map((x) => x.trim()).filter(Boolean);
}

const migDir = join(ROOT, 'supabase/migrations');
for (const f of readdirSync(migDir).filter((n) => n.endsWith('.sql')).sort()) {
  const sql = readFileSync(join(migDir, f), 'utf8').replace(/--.*$/gm, '');
  let m;
  const ct = /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)\s*\(([\s\S]*?)\n\)\s*;/gi;
  while ((m = ct.exec(sql))) {
    for (const p of splitTop(m[2])) {
      const w = p.split(/\s+/)[0]?.replace(/"/g, '');
      if (!w || /^(constraint|primary|unique|check|foreign|like)$/i.test(w)) continue;
      addCol(m[1], w);
    }
  }
  const at = /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.(\w+)([\s\S]*?);/gi;
  while ((m = at.exec(sql))) {
    let a;
    const add = /add\s+column\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/gi;
    while ((a = add.exec(m[2]))) addCol(m[1], a[1]);
    const ren = /rename\s+column\s+"?(\w+)"?\s+to\s+"?(\w+)"?/gi;
    while ((a = ren.exec(m[2]))) addCol(m[1], a[2]);
  }
}

function walk(dir, exts, out = []) {
  for (const n of readdirSync(dir)) {
    if (['node_modules', '.next', '.dart_tool', 'build', '.git'].includes(n)) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => n.endsWith(e))) out.push(p);
  }
  return out;
}

const sources = [
  ...walk(join(ROOT, 'apps/mobile/lib'), ['.dart']),
  ...walk(join(ROOT, 'apps/web/src'), ['.ts', '.tsx']),
];

const problems = [];
let selects = 0;
let writeKeys = 0;

for (const file of sources) {
  const text = readFileSync(file, 'utf8');
  const rel = relative(ROOT, file).replace(/\\/g, '/');
  const re = /\.from\(\s*['"](\w+)['"]\s*\)([\s\S]{0,400}?)(?=\.from\(|;)/g;
  let m;
  while ((m = re.exec(text))) {
    const t = m[1];
    const cols = tables.get(t);
    if (!cols) continue; // storage bucket vb.
    const line = text.slice(0, m.index).split('\n').length;
    const sel = /\.select\(\s*(?:`([^`]*)`|'([^']*)'|"([^"]*)")/.exec(m[2]);
    if (sel) {
      const str = (sel[1] ?? sel[2] ?? sel[3] ?? '').replace(/\$\{[^}]*\}/g, '');
      selects++;
      for (const part of splitTop(str)) {
        if (part === '*' || part.includes('(') || part.includes('!')) continue;
        const name = part.split(':').pop().trim().toLowerCase();
        if (/^[a-z_0-9]+$/.test(name) && !cols.has(name)) {
          problems.push(`${rel}:${line} select ${t}.${name} şemada yok`);
        }
      }
    }
    const mut = /\.(insert|update|upsert)\(\s*\{([\s\S]*?)\}\s*[,)]/.exec(m[2]);
    if (mut) {
      for (let part of splitTop(mut[2])) {
        part = part.replace(/^if\s*\([^)]*\)\s*/, '');
        const k = /^(?:'(\w+)'|"(\w+)"|(\w+))\s*:/.exec(part);
        if (!k) continue;
        const key = (k[1] ?? k[2] ?? k[3]).toLowerCase();
        writeKeys++;
        if (!cols.has(key)) problems.push(`${rel}:${line} ${mut[1]} ${t}.${key} şemada yok`);
      }
    }
  }
}

test('Web & Mobil literal sorgularındaki sütunlar migration şemasıyla uyumlu olmalı', () => {
  assert.ok(tables.size >= 25, `Şema ayrıştırılamadı (tablo: ${tables.size})`);
  assert.ok(selects >= 50, `Yeterli select bulunamadı (${selects})`);
  assert.deepEqual(problems, [], `Şemada olmayan sütun referansları:\n${problems.join('\n')}`);
  assert.ok(writeKeys > 0);
});
