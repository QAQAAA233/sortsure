import { readFileSync } from 'node:fs';
import { createRest } from './cf_rest.mjs';
import { createModel } from '../core/models.js';
import { judge } from '../core/judge.js';
const rulesets = { toronto: JSON.parse(readFileSync(new URL('../data/rulesets/toronto.json', import.meta.url))), taipei: JSON.parse(readFileSync(new URL('../data/rulesets/taipei.json', import.meta.url))) };
const rest = await createRest();
const model = createModel({ run: rest.run });
const verbose = process.env.VERBOSE === '1';
const cases = process.argv.slice(2).map((a) => a.split('|'));
for (const [city, text] of cases) {
  const t0 = Date.now();
  try {
    const r = await judge({ city, text }, { rulesets, model, record: (e) => { if (verbose) console.log('  ', JSON.stringify(e).slice(0, 500)); } });
    console.log(city, text, '=>', JSON.stringify(r.status === 'done' ? r.results.map((x) => x.status === 'verified' ? [x.component, x.bin.id, x.rule.id] : [x.component, 'ABSTAIN', x.code, x.lastFailures?.map((f) => f.code)]) : r.question ?? r), Date.now() - t0, 'ms');
  } catch (e) { console.log(city, text, 'ERROR', e.message, e.raw ?? ''); }
}
