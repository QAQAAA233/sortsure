// Builds the evaluation question sets from the City of Toronto table.
//   test: 300 items, stratified by bin, frozen (eval/questions_test.json, sha256 in eval/FROZEN.txt)
//   dev : 60 items, disjoint from test, used while tuning prompts (eval/questions_dev.json)
// The only model input is the official item name; the phrase it returns is what the person "says".
// Usage: node --use-system-ca eval/build_set.mjs [--rewrite]    (--rewrite calls Workers AI; free tier)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRest } from './cf_rest.mjs';
import { createModel } from '../core/models.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toronto = JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8'));

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function shuffle(a, r) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const QUOTA_TEST = { blue: 55, garbage: 55, green: 40, hhw: 60, ewaste: 20, oversized: 15, depot: 15, not_accepted: 15, metal: 10, yard: 14, tree: 1 };
const QUOTA_DEV = { blue: 10, garbage: 10, green: 7, hhw: 12, ewaste: 4, oversized: 4, depot: 4, not_accepted: 4, metal: 2, yard: 3 };

const r = rng(20261206);
const pool = new Map();
for (const rule of toronto.rules) {
  if (!pool.has(rule.bin)) pool.set(rule.bin, []);
  pool.get(rule.bin).push(rule);
}
const used = new Set();
function draw(quota) {
  const out = [];
  for (const [bin, n] of Object.entries(quota)) {
    const candidates = shuffle(pool.get(bin), r).filter((x) => !used.has(x.id));
    for (const rule of candidates.slice(0, n)) { used.add(rule.id); out.push(rule); }
  }
  return out;
}
const testRules = draw(QUOTA_TEST);
const devRules = draw(QUOTA_DEV);

const model = process.argv.includes('--rewrite') ? createModel({ run: (await createRest()).run, temperature: 0.7 }) : null;
async function phrase(rule) {
  const messages = [
    { role: 'system', content: 'You turn an official waste-item name into the words a person would use when they hold the item in their hand and type what it is. Reply with JSON only: {"phrase":"..."}. 2 to 7 words, English, everyday wording; prefer the common name or a natural synonym when one exists, otherwise keep the words. Never write a question and never mention bins or waste. Keep brand names. Do not add materials, colours, sizes or conditions that are not in the official name. Examples: "aluminum pie plate" -> "foil pie tin"; "plastic overwrap (around water bottles)" -> "plastic wrap from a case of water"; "hard drives" -> "old computer hard drive"; "loose leaf tea" -> "leftover loose tea leaves".' },
    { role: 'user', content: rule.names[0] },
  ];
  let p = '';
  for (let i = 0; i < 3; i++) {
    const res = await model.choose(messages);
    p = String(res.phrase ?? '').trim();
    if (p && !/\?|^where|^how|\bgo\b/i.test(p)) break;
  }
  return p;
}

async function build(rules, file) {
  const existing = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
  const byId = new Map(existing.map((q) => [q.ruleId, q]));
  const out = [];
  for (const rule of rules) {
    let q = byId.get(rule.id);
    if (!q) {
      q = { ruleId: rule.id, official: rule.item, bin: rule.bin, category: rule.category, phrase: null };
      if (model) { try { q.phrase = await phrase(rule); } catch (e) { console.log('rewrite failed', rule.id, e.message); } }
    } else if ((!q.phrase || process.argv.includes('--redo')) && model) {
      try { q.phrase = await phrase(rule); } catch (e) { console.log('rewrite failed', rule.id, e.message); }
    }
    out.push(q);
  }
  writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(path.basename(file), out.length, 'items,', out.filter((q) => q.phrase).length, 'with phrase');
}

await build(testRules, path.join(root, 'eval/questions_test.json'));
await build(devRules, path.join(root, 'eval/questions_dev.json'));
