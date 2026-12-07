// Reads the live site back and checks that the results page can show the numbers the texts quote.
//   node scripts/verify_live.mjs <site-url>
// Fails (exit 1) if a results file is missing, or if the live main table is not the snapshot pinned at submission.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!base) throw new Error('Usage: node scripts/verify_live.mjs <site-url>');
const problems = [];
const get = async (p) => { const r = await fetch(`${base}${p}`, { redirect: 'follow' }); return { ok: r.ok, status: r.status, text: await r.text() }; };

for (const p of ['/', '/eval.html', '/eval/summary.json', '/eval/sentences.json', '/eval/results.jsonl', '/eval/questions_test.json', '/eval/run_info.json', '/eval/meta.json', '/api/status']) {
  const r = await get(p);
  console.log(r.ok ? 'ok  ' : 'FAIL', r.status, p);
  if (!r.ok) problems.push(`${p} returned ${r.status}`);
}
// The page's main table is the version frozen at submission. The pin was written when that run was finalized, so a later
// deploy (for example an extended run) cannot swap the numbers the submitted texts quote.
try {
  const pin = JSON.parse(readFileSync(path.join(root, 'submission/snapshot_pin.json'), 'utf8'));
  for (const [file, key] of [['summary.json', 'summarySha256'], ['sentences.json', 'sentencesSha256']]) {
    const live = createHash('sha256').update((await get(`/eval/${file}`)).text).digest('hex');
    const localHash = createHash('sha256').update(readFileSync(path.join(root, 'public/eval', file))).digest('hex');
    if (live !== pin[key]) problems.push(`live /eval/${file} is not the snapshot pinned on ${pin.date}`);
    if (localHash !== pin[key]) problems.push(`local public/eval/${file} is not the snapshot pinned on ${pin.date}`);
  }
  const meta = JSON.parse((await get('/eval/meta.json')).text);
  console.log(`snapshot on the live page: ${meta.questions} of ${meta.questionsInSet} items, ${meta.date}, code ${meta.codeVersion}`);
  const x = await get('/eval/extended/meta.json');
  console.log(x.ok ? `extended section on the live page: ${JSON.parse(x.text).questions} items, ${JSON.parse(x.text).date}` : 'no extended section yet');
} catch (e) { problems.push(`snapshot check: ${e.message}`); }
if (problems.length) { console.error('\nNot ready:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('\nThe results page data is live and matches the local summary.');
