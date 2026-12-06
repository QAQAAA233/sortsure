// Day-one vision test: which Workers AI model names the item in an openly licensed photo?
// Usage: node --use-system-ca eval/vision_test.mjs <modelId> [<modelId> ...]
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRest } from './cf_rest.mjs';
import { observeMessages } from '../core/prompts.js';
import { openRuleset } from '../core/ruleset.js';
import { parseJsonLoose, textOf } from '../core/models.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rs = openRuleset(JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8')));
const photos = JSON.parse(readFileSync(path.join(root, 'data/photos/photos.json'), 'utf8'));
const rest = await createRest();
const report = [];
for (const modelId of process.argv.slice(2)) {
  let hit = 0; let parsed = 0; let neurons = 0; let ms = 0; const rows = [];
  for (const p of photos) {
    const dataUrl = 'data:image/jpeg;base64,' + readFileSync(path.join(root, 'data/photos', p.file)).toString('base64');
    const messages = observeMessages(rs, { text: '', imageDataUrl: dataUrl });
    const t0 = Date.now();
    try {
      const res = await rest.run(modelId, { messages, temperature: 0.1, max_tokens: 500, ...(modelId.includes('gemma-4') ? { chat_template_kwargs: { enable_thinking: false } } : {}) });
      ms += Date.now() - t0; neurons += res.usage?.neurons ?? 0;
      const obs = parseJsonLoose(textOf(res)); parsed++;
      const names = (obs.components ?? []).flatMap((c) => [c.name, ...(c.names ?? [])]).join(' ').toLowerCase();
      const ok = p.expect.some((e) => names.includes(e));
      if (ok) hit++;
      rows.push({ file: p.file, ok, names });
    } catch (e) { rows.push({ file: p.file, ok: false, error: String(e.message).slice(0, 100) }); }
  }
  report.push({ modelId, photos: photos.length, parsed, hit, neurons: Math.round(neurons), avgSeconds: +(ms / 1000 / photos.length).toFixed(1), rows });
  console.log(modelId, `named ${hit}/${photos.length}, parsed ${parsed}, ${Math.round(neurons)} neurons, ${(ms / 1000 / photos.length).toFixed(1)} s each`);
  for (const r of rows.filter((x) => !x.ok)) console.log('   miss', r.file, r.error ?? r.names.slice(0, 90));
}
writeFileSync(path.join(root, 'eval/vision_test_report.json'), JSON.stringify(report, null, 1));
