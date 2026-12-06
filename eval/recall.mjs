// How often does the right rule appear among the retrieved candidates? (no AI involved; uses the reworded phrase as the query)
import { readFileSync } from 'node:fs';
import { openRuleset } from '../core/ruleset.js';
import { retrieve } from '../core/retrieve.js';
const rs = openRuleset(JSON.parse(readFileSync(new URL('../data/rulesets/toronto.json', import.meta.url), 'utf8')));
for (const set of ['dev', 'test']) {
  const qs = JSON.parse(readFileSync(new URL(`./questions_${set}.json`, import.meta.url), 'utf8'));
  for (const k of [12, 16, 24, 32]) {
    const hit = qs.filter((q) => retrieve(rs, [q.phrase], k).some((c) => c.rule.id === q.ruleId)).length;
    console.log(set, 'top', k, `${hit}/${qs.length}`);
  }
}
