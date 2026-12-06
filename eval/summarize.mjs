// Turns results.jsonl into summary.json (numbers shown on the evaluation page and in the write-up).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openRuleset } from '../core/ruleset.js';
import { retrieve } from '../core/retrieve.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(process.argv[2]);
const rows = readFileSync(path.join(dir, 'results.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const rulesets = { toronto: JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8')), taipei: JSON.parse(readFileSync(path.join(root, 'data/rulesets/taipei.json'), 'utf8')) };
const toronto = openRuleset(rulesets.toronto);
const HAZ = new Set(['hhw', 'ewaste']);
const CURBSIDE_WRONG = new Set(['blue', 'green', 'garbage']);

function tally(subset) {
  const t = { n: subset.length, sortsure: { correct: 0, wrongShown: 0, noAnswer: 0 }, alone: { correct: 0, wrong: 0, invalid: 0 }, questions: 0, neurons: 0, ms: 0 };
  for (const r of subset) {
    const s = r.system;
    if (s.status === 'verified' && s.bin === r.truth) t.sortsure.correct++; else if (s.status === 'verified') t.sortsure.wrongShown++; else t.sortsure.noAnswer++;
    if (r.baseline?.bin === r.truth) t.alone.correct++; else if (!r.baseline?.bin || !openRuleset(rulesets[r.city ?? 'toronto']).bins.has(r.baseline.bin)) t.alone.invalid++; else t.alone.wrong++;
    t.questions += r.asked?.length ?? 0; t.neurons += r.neurons ?? 0; t.ms += r.ms ?? 0;
  }
  return t;
}
const hazard = rows.filter((r) => HAZ.has(r.truth));
const hazardMisplaced = (pick) => hazard.filter((r) => CURBSIDE_WRONG.has(pick(r))).length;
const byBin = {};
for (const r of rows) (byBin[r.truth] ??= []).push(r);

let recall = 0;
for (const r of rows.filter((x) => (x.city ?? 'toronto') === 'toronto')) {
  const queries = [r.phrase, ...(r.observation?.components?.[0]?.names ?? [])];
  if (retrieve(toronto, queries, 12).some((c) => c.rule.id === r.ruleId)) recall++;
}

const total = tally(rows);
const summary = {
  generatedFor: path.basename(dir),
  questions: rows.length,
  sortsure: total.sortsure,
  alone: total.alone,
  hazardous: {
    questions: hazard.length,
    sortsureSentToCurbside: hazardMisplaced((r) => (r.system.status === 'verified' ? r.system.bin : null)),
    aloneSentToCurbside: hazardMisplaced((r) => r.baseline?.bin),
  },
  retrievalRecallAt12: recall,
  avgQuestionsAsked: total.questions / Math.max(1, rows.length),
  avgNeurons: total.neurons / Math.max(1, rows.length),
  avgSeconds: total.ms / 1000 / Math.max(1, rows.length),
  perBin: Object.fromEntries(Object.entries(byBin).map(([k, v]) => [k, tally(v)])),
};
writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ ...summary, perBin: undefined }, null, 1));
