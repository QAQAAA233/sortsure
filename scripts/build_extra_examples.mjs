// Adds two more saved answers to data/examples.json, so a reviewer still sees the photo flow and the bin check when
// the day's AI allowance is used up: one photo (a paper coffee cup) and one bin check (three items, two in the wrong bin).
// Real runs of the full pipeline, recorded once. Existing entries are kept.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRest } from '../eval/cf_rest.mjs';
import { createModel } from '../core/models.js';
import { judge } from '../core/judge.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rulesets = { toronto: JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8')), taipei: JSON.parse(readFileSync(path.join(root, 'data/rulesets/taipei.json'), 'utf8')) };
const rest = await createRest();
const model = createModel({ run: rest.run });
const file = path.join(root, 'data/examples.json');
const examples = JSON.parse(readFileSync(file, 'utf8')).filter((e) => !['photo', 'bincheck'].includes(e.kind));

async function answerUntilDone(input, say) {
  const answers = {}; let observation = input.observation; let r;
  for (let turn = 0; turn < 4; turn++) {
    r = await judge({ ...input, observation, answers }, { rulesets, model });
    observation = r.observation ?? observation;
    if (r.status !== 'ask') break;
    const key = Object.keys(say).find((k) => r.question.feature.toLowerCase().includes(k));
    if (key === undefined) break;
    answers[r.question.id] = say[key];
  }
  return r;
}

const photo = readFileSync(path.join(root, 'data/photos/paper_coffee_cup.jpg'));
const pr = await answerUntilDone({ city: 'toronto', text: '', imageDataUrl: `data:image/jpeg;base64,${photo.toString('base64')}` }, { black: false, compostable: false });
if (pr.status === 'done' && pr.results.every((x) => x.status === 'verified')) {
  examples.push({ kind: 'photo', city: 'toronto', label: 'Photo of a takeaway cup', response: { status: 'done', results: pr.results } });
  console.log('photo ok', pr.results.map((x) => `${x.component}:${x.bin.id}`).join(', '));
} else console.log('photo example skipped', pr.status);

const items = [{ text: 'banana peel', bin: 'blue' }, { text: 'clean pizza box', bin: 'blue' }, { text: 'AA batteries', bin: 'garbage' }];
const rows = []; let ok = true;
for (const [index, it] of items.entries()) {
  const r = await answerUntilDone({ city: 'toronto', text: it.text }, { plastic: false, greasy: false, soiled: false, black: false, compostable: false });
  if (r.status !== 'done') { ok = false; console.log('bin item unsettled', it.text, r.status); break; }
  rows.push({ index, text: it.text, putIn: it.bin, observation: r.observation, results: r.results });
}
if (ok) { examples.push({ kind: 'bincheck', city: 'toronto', label: 'Bin with three items', items, response: { status: 'done', rows } }); console.log('bincheck ok', rows.map((r) => `${r.text}:${r.results[0]?.bin?.id ?? r.results[0]?.status}`).join(', ')); }
writeFileSync(file, JSON.stringify(examples, null, 1) + '\n');
