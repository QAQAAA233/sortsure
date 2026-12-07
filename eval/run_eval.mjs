// Runs the evaluation: SortSure (full pipeline) and the same model answering on its own, per question.
//   node --use-system-ca eval/run_eval.mjs --set dev|test --out eval/runs/<name> [--limit N] [--stop-at 9000]
// Resumable: results.jsonl is appended one line per finished question; rerun the same command to continue.
// Budget: stops when today's Workers AI usage (read from Cloudflare) reaches --stop-at neurons, so the free allowance holds.
import { readFileSync, appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createRest } from './cf_rest.mjs';
import { createModel } from '../core/models.js';
import { judge } from '../core/judge.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const set = arg('set', 'dev');
const out = path.resolve(arg('out', `eval/runs/${set}-${new Date().toISOString().slice(0, 10)}`));
const limit = Number(arg('limit', 100000));
const stopAt = Number(arg('stop-at', 8000));   // evaluation stops here; the public site's normal cap is 9,000 of the same shared total (src/cap.js)
const siteUrl = process.env.SORTSURE_URL;       // e.g. https://sortsure.<subdomain>.workers.dev (shared daily counter)
const adminToken = process.env.SORTSURE_ADMIN_TOKEN;
mkdirSync(out, { recursive: true });

const rulesets = { toronto: JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8')), taipei: JSON.parse(readFileSync(path.join(root, 'data/rulesets/taipei.json'), 'utf8')) };
let questions = JSON.parse(readFileSync(path.join(root, `eval/questions_${set}.json`), 'utf8')).filter((q) => q.phrase).slice(0, limit);
const redoFrom = arg('redo-from', null);
if (redoFrom) {
  // Only the questions SortSure did not answer correctly last time (tuning aid for the dev set).
  const prev = readFileSync(path.join(path.resolve(redoFrom), 'results.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const bad = new Set(prev.filter((r) => !(r.system.status === 'verified' && r.system.bin === r.truth)).map((r) => `${r.city}|${r.ruleId}|${r.phrase}`));
  questions = questions.filter((q) => bad.has(`${q.city ?? 'toronto'}|${q.ruleId}|${q.phrase}`));
}
const key = (q) => `${q.city ?? 'toronto'}|${q.ruleId}|${q.phrase}`;
// Questions run in a fixed shuffled order, so a run that stops early (daily allowance) is still a fair sample of every bin.
{
  let s = 20261207 >>> 0;
  const next = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = questions.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [questions[i], questions[j]] = [questions[j], questions[i]]; }
}
const resultsFile = path.join(out, 'results.jsonl');
const done = new Set(existsSync(resultsFile) ? readFileSync(resultsFile, 'utf8').split('\n').filter(Boolean).map((l) => { const r = JSON.parse(l); return `${r.city}|${r.ruleId}|${r.phrase}`; }) : []);

const rest = await createRest();
const baseUsage = await rest.usageToday();
console.log('neurons used today before this run:', Math.round(baseUsage.neurons), '| stop at', stopAt, '| to do', questions.filter((q) => !done.has(key(q))).length);
let spent = 0;
// One total for the day: what Cloudflare reports (it lags a few minutes), what this run has spent itself, and,
// when SORTSURE_URL is set, the public site's counter, which this run raises to the same figure (never lowers).
async function todayTotal() {
  const cf = (await rest.usageToday()).neurons;
  const own = baseUsage.neurons + spent;
  const floor = Math.max(cf, own);
  if (!siteUrl || !adminToken) return floor;
  const res = await fetch(`${siteUrl}/api/_admin/floor`, { method: 'POST', headers: { 'X-Admin-Token': adminToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ neurons: floor }) });
  if (!res.ok) throw new Error(`site counter refused: HTTP ${res.status}`);
  return Math.max(floor, (await res.json()).neurons);
}
const meter = (res) => { spent += res?.usage?.neurons ?? 0; return res; };
const run = async (id, input) => meter(await rest.run(id, input));
const model = createModel({ run });
const baseline = createModel({ run, temperature: 0 });

const binLine = (c) => rulesets[c].bins.map((b) => `${b.id} = ${b.label} (${b.hint})`).join('; ');
async function directAnswer(phrase, c) {
  const messages = [
    { role: 'system', content: `You answer which waste bin or category an item goes in for a household in ${rulesets[c].name}. Reply with JSON only: {"bin":"<one of the ids>"}. Ids: ${binLine(c)}.` },
    { role: 'user', content: phrase },
  ];
  return (await baseline.choose(messages)).bin;
}
async function oracle(official, question) {
  const messages = [
    { role: 'system', content: 'You are an ordinary person holding exactly this item and can see and handle it. Answer the question about it using common sense about what such an item is like (its colour, material, size, whether it is clean or dirty). Reply with JSON only: {"answer":"yes"|"no"|"unsure"}. Use "unsure" only when nobody could tell by looking at this item.' },
    { role: 'user', content: `Item description: ${official}\nQuestion: ${question}` },
  ];
  return (await baseline.choose(messages)).answer;
}

let n = 0; let skipped = 0; let consecutiveErrors = 0; let stopReason = 'all questions done';
const totalQuestions = questions.length;
for (const q of questions) {
  if (done.has(key(q))) continue;
  const today = await todayTotal();
  if (today >= stopAt) { stopReason = `daily AI budget reached (${Math.round(today)} of the ${stopAt} allowed neurons used today, shared with the public site)`; console.log('stopping:', stopReason); break; }
  if (consecutiveErrors >= 5) { stopReason = 'five service errors in a row'; console.log('stopping:', stopReason); break; }
  const t0 = Date.now(); const before = spent;
  const rec = { city: q.city ?? 'toronto', ruleId: q.ruleId, official: q.official, phrase: q.phrase, truth: q.bin, category: q.category };
  try {
    const trace = [];
    let observation; let answersMap = {}; let asked = []; let res;
    for (let turn = 0; turn < 4; turn++) {
      res = await judge({ city: q.city ?? 'toronto', text: q.phrase, observation, answers: answersMap }, { rulesets, model, record: (e) => { if (e.kind === 'choice' || e.kind === 'check' || e.kind === 'candidates') trace.push(e); } });
      observation = res.observation ?? observation;
      if (res.status !== 'ask') break;
      const a = await oracle(q.official, res.question.text);
      asked.push({ question: res.question.text, answer: a });
      answersMap[res.question.id] = a === 'yes' ? true : a === 'no' ? false : null;
    }
    const r0 = res.results?.[0];
    rec.system = res.status === 'done' && r0 ? { status: r0.status, bin: r0.bin?.id ?? null, rule: r0.rule?.id ?? null, code: r0.code ?? null, attempts: r0.attempts, components: res.results.length, failures: r0.lastFailures?.map((f) => f.code) ?? null } : { status: res.status, error: res.error ?? null };
    rec.trace = trace;
    rec.asked = asked;
    rec.observation = observation;
  } catch (e) { rec.system = { status: 'error', error: String(e.message).slice(0, 120), free: !!e.free }; if (e.free) { stopReason = 'Cloudflare reported the daily allowance as used'; console.log('stopping:', stopReason); break; } }
  try { rec.baseline = { bin: await directAnswer(q.phrase, q.city ?? 'toronto') }; } catch (e) { rec.baseline = { bin: null, error: String(e.message).slice(0, 120) }; }
  rec.neurons = Math.round((spent - before) * 10) / 10; rec.ms = Date.now() - t0;
  // A service error is not an answer: it is not counted, and the question is tried again on the next run.
  if (rec.system.status === 'error' || rec.baseline.bin === null && rec.baseline.error) { skipped++; consecutiveErrors++; continue; }
  consecutiveErrors = 0;
  appendFileSync(resultsFile, JSON.stringify(rec) + '\n');
  n++; if (n % 10 === 0) console.log(n, 'done', Math.round(spent), 'neurons this run');
}
const sha = (f) => createHash('sha256').update(readFileSync(path.join(root, f))).digest('hex').slice(0, 16);
writeFileSync(path.join(out, 'run_info.json'), JSON.stringify({ set, finishedAt: new Date().toISOString(), neuronsThisRun: Math.round(spent), questionFile: `eval/questions_${set}.json`, questionFileSha256: sha(`eval/questions_${set}.json`), codeSha256: Object.fromEntries(['core/prompts.js', 'core/judge.js', 'core/verifier.js', 'core/ruleset.js', 'core/retrieve.js', 'core/models.js'].map((f) => [f, sha(f)])), model: '@cf/google/gemma-4-26b-a4b-it' }, null, 1));
const doneNow = !existsSync(resultsFile) ? 0 : readFileSync(resultsFile, 'utf8').split(String.fromCharCode(10)).filter(Boolean).length;
const info = JSON.parse(readFileSync(path.join(out, 'run_info.json'), 'utf8')); info.questionsInSet = JSON.parse(readFileSync(path.join(root, 'eval/questions_' + set + '.json'), 'utf8')).length;
writeFileSync(path.join(out, 'run_info.json'), JSON.stringify({ ...info, stopReason, questionsInSet: JSON.parse(readFileSync(path.join(root, `eval/questions_${set}.json`), 'utf8')).length, questionsAnsweredInTotal: doneNow, questionsThisRun: n, serviceErrorsSkipped: skipped }, null, 1));
console.log(`RESULT: ${doneNow} of ${info.questionsInSet ?? totalQuestions} questions answered in total (${n} in this run, ${skipped} service errors skipped). Stopped because: ${stopReason}. ${Math.round(spent)} neurons this run.`);
