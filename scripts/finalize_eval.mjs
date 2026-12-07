// After an evaluation run: write summary.json and publish the run on the site's results page.
//   node scripts/finalize_eval.mjs [run-dir] [--as snapshot|extended]
//
// snapshot (default, run dir eval/runs/test-final): the numbers as they stood when the work was submitted. They go to
//   public/eval/ and are pinned (submission/snapshot_pin.json). Once pinned they are never overwritten, so the texts that
//   quote them keep matching the page. Pass --replace-snapshot only to deliberately start over before submitting.
// extended (run dir eval/runs/test-extended): the same frozen test set, run on until every item was answered.
//   It goes to public/eval/extended/ and the page shows it as its own section next to the snapshot.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSummary, phrases } from './numbers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const kind = arg('as', 'snapshot');
if (!['snapshot', 'extended'].includes(kind)) throw new Error('--as must be snapshot or extended');
const positional = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && all[i - 1] === '--as'));
const dir = path.resolve(root, positional[0] ?? (kind === 'snapshot' ? 'eval/runs/test-final' : 'eval/runs/test-extended'));
execFileSync(process.execPath, [path.join(root, 'eval/summarize.mjs'), dir], { stdio: 'ignore' });

const site = kind === 'snapshot' ? path.join(root, 'public/eval') : path.join(root, 'public/eval/extended');
const pinFile = path.join(root, 'submission/snapshot_pin.json');
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const summaryFile = path.join(dir, 'summary.json');

if (kind === 'snapshot' && existsSync(pinFile) && !process.argv.includes('--replace-snapshot')) {
  const pin = JSON.parse(readFileSync(pinFile, 'utf8'));
  if (pin.summarySha256 !== sha(summaryFile)) throw new Error(`The snapshot was pinned on ${pin.date} (${pin.questions} items). This run's summary is different, so it is not published as the snapshot. Use --as extended for a longer run, or --replace-snapshot to start over before submitting.`);
}

mkdirSync(site, { recursive: true });
copyFileSync(summaryFile, path.join(site, 'summary.json'));
const info = JSON.parse(readFileSync(path.join(dir, 'run_info.json'), 'utf8'));
copyFileSync(path.join(dir, 'run_info.json'), path.join(site, 'run_info.json'));
if (kind === 'snapshot') copyFileSync(path.join(root, 'eval/questions_test.json'), path.join(site, 'questions_test.json'));
// The downloadable results leave out the per-call trace (long) and keep everything a reader needs to check a row.
const lines = readFileSync(path.join(dir, 'results.jsonl'), 'utf8').split(String.fromCharCode(10)).filter(Boolean)
  .map((l) => { const r = JSON.parse(l); delete r.trace; return JSON.stringify(r); });
writeFileSync(path.join(site, 'results.jsonl'), lines.join(String.fromCharCode(10)) + String.fromCharCode(10));

const summary = loadSummary(summaryFile);
const p = phrases(summary);
// The results page shows these exact sentences, so the page, the Devpost texts and the video quote the same words.
writeFileSync(path.join(site, 'sentences.json'), JSON.stringify({ lead: p.lead, rateLine: p.rateLine, hazard: p.hazard, coverage: p.coverage }, null, 1));
// What the page prints above each table: which run it is, how many items, on which day (Taiwan time), with which code.
const date = new Date(info.finishedAt ?? Date.now()).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
const version = createHash('sha256').update(JSON.stringify(info.codeSha256 ?? {})).digest('hex').slice(0, 8);
const meta = { kind, date, questions: summary.questions, questionsInSet: summary.questionsInSet ?? summary.questions, codeVersion: version, questionSet: (info.questionFileSha256 ?? '').slice(0, 8) };
writeFileSync(path.join(site, 'meta.json'), JSON.stringify(meta, null, 1));

if (kind === 'snapshot') {
  writeFileSync(pinFile, JSON.stringify({ date, questions: summary.questions, codeVersion: version, summarySha256: sha(path.join(site, 'summary.json')), sentencesSha256: sha(path.join(site, 'sentences.json')) }, null, 1));
  console.log(`snapshot pinned: ${summary.questions} items, ${date}, code ${version}`);
} else {
  // The extended run must be the same code and the same test set as the snapshot, or the two sections are not comparable.
  const snap = JSON.parse(readFileSync(path.join(root, 'public/eval/meta.json'), 'utf8'));
  if (snap.codeVersion !== version || snap.questionSet !== meta.questionSet) throw new Error(`The extended run used a different code version or question set than the snapshot (${snap.codeVersion}/${snap.questionSet} against ${version}/${meta.questionSet}). Do not publish it as an extension.`);
  console.log(`extended run published: ${summary.questions} items, ${date}, code ${version}`);
}
console.log(p.short);
console.log(p.coverage);
