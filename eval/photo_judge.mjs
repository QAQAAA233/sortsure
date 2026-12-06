// Runs the whole pipeline on the openly licensed photos (Toronto rules) and prints what it said.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRest } from './cf_rest.mjs';
import { createModel } from '../core/models.js';
import { judge } from '../core/judge.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rulesets = { toronto: JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8')), taipei: JSON.parse(readFileSync(path.join(root, 'data/rulesets/taipei.json'), 'utf8')) };
const photos = JSON.parse(readFileSync(path.join(root, 'data/photos/photos.json'), 'utf8'));
const rest = await createRest();
let neurons = 0;
const model = createModel({ run: async (id, input) => { const r = await rest.run(id, input); neurons += r.usage?.neurons ?? 0; return r; } });
const city = process.argv[2] ?? 'toronto';
const out = [];
for (const p of photos) {
  const imageDataUrl = 'data:image/jpeg;base64,' + readFileSync(path.join(root, 'data/photos', p.file)).toString('base64');
  const t0 = Date.now(); const events = [];
  const r = await judge({ city, imageDataUrl }, { rulesets, model, record: (e) => events.push(e) });
  const line = r.status === 'done' ? r.results.map((x) => x.status === 'verified' ? `${x.component} -> ${x.bin.id} [${x.rule.id} ${x.rule.item}]` : `${x.component} -> NO ANSWER (${x.code})`).join('; ') : r.status === 'ask' ? `ASK ${r.question.text}` : JSON.stringify(r);
  console.log(`${p.label.padEnd(22)} ${line}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  out.push({ photo: p.file, response: r });
}
console.log('neurons', Math.round(neurons));
writeFileSync(path.join(root, `eval/photo_judge_${city}.json`), JSON.stringify(out, null, 1));
