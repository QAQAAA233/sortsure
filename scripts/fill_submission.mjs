// Builds the two Devpost texts from the templates in submission/ and one evaluation summary.
//   node scripts/fill_submission.mjs --summary eval/runs/test-final/summary.json [--draft]
// Links come from submission/links.json ({ "url", "repo", "video" }). Without --draft, a missing link or a
// summary that is not from the frozen test set is an error, and so is any banned wording in the output.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSummary, phrases, fill } from './numbers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const draft = process.argv.includes('--draft');
const summaryFile = path.resolve(root, arg('summary', 'eval/runs/test-final/summary.json'));
const summary = loadSummary(summaryFile);
if (!draft && !/test/.test(summary.generatedFor)) throw new Error(`Final texts need a run on the frozen test set, got "${summary.generatedFor}". Use --draft for a trial.`);

import { links } from './links.mjs';
const p = phrases(summary);
const values = {
  paragraph: p.paragraph,
  // In a draft the results files are not published yet, so the sentence says so instead of claiming the page already has them.
  shows: draft ? 'will show (once the frozen run is published)' : 'shows',
  // When the texts quote the extended run, they say which section of the results page holds it.
  where_note: /extended/.test(summary.generatedFor) ? ` (section "Extended run, completed ${new Date(JSON.parse(readFileSync(path.join(path.dirname(summaryFile), 'run_info.json'), 'utf8')).finishedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })}")` : '',
  cost: p.cost,
  seconds: p.seconds,
  url: links.url ?? '',
  repo: links.repo ?? '',
  video: links.video ?? (draft ? '(video link added after upload)' : ''),
};

const includeRe = new RegExp('<!-- include: (\\S+) -->', 'g');
const withIncludes = (t, depth = 0) => {
  if (depth > 3) throw new Error('include nesting too deep');
  return t.replace(includeRe, (m, f) => withIncludes(readFileSync(path.join(root, 'submission/parts', f), 'utf8').trim(), depth + 1));
};

// Wording we do not use in competition text (see the writing rules for competition documents).
const BANNED = ['ensure', 'best-in-class', 'leading', 'unique', 'perfect', 'seamless', 'revolutionary', 'cutting-edge', 'game-chang', 'robust solution', 'delve', 'leverage', '!', String.fromCharCode(0x2014), String.fromCharCode(0x2013)];

mkdirSync(path.join(root, 'submission/out'), { recursive: true });
for (const name of ['slay', 'arbiter_theme']) {
  const tpl = readFileSync(path.join(root, `submission/${name}.md.tpl`), 'utf8');
  // The video link is entered in its own Devpost field; the line that repeats it in the text is dropped until it exists.
  const body = values.video || draft ? tpl : tpl.split(String.fromCharCode(10)).filter((l) => !l.includes('{{video}}')).join(String.fromCharCode(10));
  const out = fill(withIncludes(body), values);
  const hits = BANNED.filter((b) => out.toLowerCase().includes(b));
  if (hits.length) throw new Error(`${name}: banned wording: ${hits.join(' ')}`);
  const file = path.join(root, `submission/out/${name}${draft ? '_DRAFT' : ''}.md`);
  writeFileSync(file, out);
  console.log('wrote', path.relative(root, file), `(${out.split(/\s+/).length} words)`);
}
writeFileSync(path.join(root, `submission/out/numbers${draft ? '_DRAFT' : ''}.json`), JSON.stringify({ run: summary.generatedFor, ...p, spoken: undefined }, null, 1));
console.log(p.short);
