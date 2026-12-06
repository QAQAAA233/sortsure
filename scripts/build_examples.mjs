// Records real answers for the "Try an example" buttons. They are shown when the free AI allowance is used up.
// Each entry runs the full pipeline once; yes/no questions are answered from the map below.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRest } from '../eval/cf_rest.mjs';
import { createModel } from '../core/models.js';
import { judge } from '../core/judge.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rulesets = { toronto: JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8')), taipei: JSON.parse(readFileSync(path.join(root, 'data/rulesets/taipei.json'), 'utf8')) };
const EXAMPLES = [
  { city: 'toronto', label: 'Takeaway coffee cup', text: 'takeaway paper coffee cup', say: {} },
  { city: 'toronto', label: 'White plastic coffee lid', text: 'white plastic lid from a coffee cup', say: { black: false, compostable: false } },
  { city: 'toronto', label: 'Banana peel', text: 'banana peel', say: {} },
  { city: 'toronto', label: 'Old phone battery', text: 'lithium ion battery from an old phone', say: {} },
  { city: 'toronto', label: 'Pizza box', text: 'clean pizza box', say: { plastic: false, greasy: false, soiled: false } },
  { city: 'taipei', label: '行動電源 Power bank', text: '行動電源', say: {} },
  { city: 'taipei', label: '保麗龍餐盒 Foam takeout box', text: '乾淨的保麗龍餐盒', say: {} },
  { city: 'taipei', label: '廚餘 Fruit peel', text: '果皮', say: {} },
];
const rest = await createRest();
const model = createModel({ run: rest.run });
const out = [];
for (const ex of EXAMPLES) {
  const answers = {}; let observation; let r;
  for (let turn = 0; turn < 4; turn++) {
    r = await judge({ city: ex.city, text: ex.text, observation, answers }, { rulesets, model });
    observation = r.observation ?? observation;
    if (r.status !== 'ask') break;
    const key = Object.keys(ex.say).find((k) => r.question.feature.toLowerCase().includes(k));
    if (key === undefined) { console.log('unanswered question for', ex.label, r.question.text); break; }
    answers[r.question.id] = ex.say[key];
  }
  const ok = r.status === 'done' && r.results.every((x) => x.status === 'verified');
  console.log(ok ? 'ok     ' : 'SKIPPED', ex.label, r.status === 'done' ? r.results.map((x) => `${x.component}:${x.bin?.id ?? x.code}`).join(', ') : r.status);
  if (ok) out.push({ city: ex.city, label: ex.label, request: { text: ex.text, answers }, response: { status: 'done', results: r.results } });
}
writeFileSync(path.join(root, 'data/examples.json'), JSON.stringify(out, null, 1));
console.log(out.length, 'examples saved');
