// Taipei question set: single items named in the official table (説明 column), 60 sampled with a fixed seed.
// The truth is the row the item is listed in. Items listed under two rows are skipped.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rs = JSON.parse(readFileSync(path.join(root, 'data/rulesets/taipei.json'), 'utf8'));
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = rng(20261207);
const seen = new Map();
for (const rule of rs.rules) for (const name of rule.names) {
  const n = name.replace(/[。*].*$/, '').trim();
  if (/^[如含另]|等$|內$/.test(n) || ['破舊', '餅乾', '零食之包裝袋', '貼紙底襯', '沾油漬', '不含油漬', '髒污', '容器', '錄音', '餐盒', '泡棉'].includes(n)) continue;
  if (n.length < 2 || n.length > 10 || /[：:請勿備註\*]/.test(n)) continue;
  seen.set(n, (seen.get(n) ?? new Set()).add(rule.id));
}
const items = [...seen].filter(([, ids]) => ids.size === 1).map(([n, ids]) => ({ phrase: n, ruleId: [...ids][0] }));
for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
const byRule = new Map(rs.rules.map((x) => [x.id, x]));
const out = items.slice(0, 60).map((x) => ({ city: 'taipei', ruleId: x.ruleId, official: x.phrase, bin: byRule.get(x.ruleId).bin, category: byRule.get(x.ruleId).category, phrase: x.phrase }));
writeFileSync(path.join(root, 'eval/questions_taipei.json'), JSON.stringify(out, null, 1));
console.log(items.length, 'distinct items; wrote', out.length);
console.log(out.slice(0, 12).map((q) => `${q.phrase} -> ${q.bin}`).join('\n'));
