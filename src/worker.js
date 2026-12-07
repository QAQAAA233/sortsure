import { judge } from '../core/judge.js';
import { createModel } from '../core/models.js';
import toronto from '../data/rulesets/toronto.json' with { type: 'json' };
import taipei from '../data/rulesets/taipei.json' with { type: 'json' };
import examples from '../data/examples.json' with { type: 'json' };
import { dailyCap } from './cap.js';
import { openRuleset } from '../core/ruleset.js';
import { retrieve } from '../core/retrieve.js';
export { Budget } from './budget.js';

const rulesets = { toronto, taipei };
// The account is on a paid Workers plan, so anything above 10,000 neurons a day is billed. The site and the
// evaluation runs share ONE counter (this Durable Object). The cap is 9,000 on normal days and 30,000 during the
// judging weeks (src/cap.js); it is checked here, in the server, on every request.
const PER_VISITOR_DAILY = 25;        // judgments per visitor per day
const MAX_BODY = 600_000;            // bytes; photos are shrunk in the browser first
const NEURONS_FALLBACK = { in: 9091, out: 27273 };

const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function neuronsOf(usage) {
  if (!usage) return 40;
  if (usage.neurons != null) return Number(usage.neurons);
  return ((usage.prompt_tokens ?? 0) * NEURONS_FALLBACK.in + (usage.completion_tokens ?? 0) * NEURONS_FALLBACK.out) / 1e6;
}

function cityInfo(id) {
  const d = rulesets[id];
  return { id, name: d.name, language: d.language, source: d.source, bins: d.bins, ruleCount: d.ruleCount, whenUnsure: d.whenUnsure };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const budget = env.BUDGET.get(env.BUDGET.idFromName('global'));

    if (url.pathname === '/api/status') {
      const b = await (await budget.fetch('https://b/read')).json();
      return json({ ok: true, cities: Object.keys(rulesets), live: b.neurons < dailyCap(), neuronsToday: Math.round(b.neurons), cap: dailyCap(), resetsAtUtc: '00:00', perVisitor: PER_VISITOR_DAILY });
    }
    if (url.pathname === '/api/cities') return json(Object.keys(rulesets).map(cityInfo));
    if (url.pathname === '/api/examples') return json(examples);

    if (url.pathname.startsWith('/api/_admin/')) {
      // Used only by the evaluation script, which reports what it spends so the site sees the same total.
      if (!env.ADMIN_TOKEN || request.headers.get('X-Admin-Token') !== env.ADMIN_TOKEN) return json({ error: 'Not found' }, 404);
      if (url.pathname === '/api/_admin/read') return json(await (await budget.fetch('https://b/read')).json());
      const body = await request.json().catch(() => ({}));
      if (url.pathname === '/api/_admin/add') return json(await (await budget.fetch('https://b/add', { method: 'POST', body: JSON.stringify({ neurons: Number(body.neurons) || 0 }) })).json());
      if (url.pathname === '/api/_admin/floor') return json(await (await budget.fetch('https://b/floor', { method: 'POST', body: JSON.stringify({ neurons: Number(body.neurons) || 0 }) })).json());
    }

    if (url.pathname === '/api/judge' && request.method === 'POST') return handleJudge(request, env, budget);
    if (url.pathname === '/api/bincheck' && request.method === 'POST') return handleBinCheck(request, env, budget);
    return json({ error: 'Not found' }, 404);
  },
};

async function readBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return { error: 'The request is too large. Use a smaller photo.' };
  try { return { body: JSON.parse(text) }; } catch { return { error: 'Bad request.' }; }
}

async function guard(request, budget, cost = 1) {
  const b = await (await budget.fetch('https://b/read')).json();
  if (b.neurons >= dailyCap()) return { blocked: 'day', message: "Today's live demo allowance is full. The saved examples on the Check an item tab are real answers. Live checks start again at 08:00 Taiwan time (00:00 UTC)." };
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  for (let i = 0; i < cost; i++) {
    const v = await (await budget.fetch('https://b/visit', { method: 'POST', body: JSON.stringify({ key: await sha(`${ip}|${new Date().toISOString().slice(0, 10)}`), limit: PER_VISITOR_DAILY }) })).json();
    if (!v.allowed) return { blocked: 'visitor', message: `This demo allows ${PER_VISITOR_DAILY} checks per visitor per day so everyone can try it. The saved examples and the Results page still work.` };
  }
  return {};
}

function makeModel(env, budget) {
  let spent = 0;
  const model = createModel({
    run: (id, input) => env.AI.run(id, input),
    onUsage: ({ usage }) => { spent += neuronsOf(usage); },
  });
  const finish = () => budget.fetch('https://b/add', { method: 'POST', body: JSON.stringify({ neurons: spent }) });
  return { model, finish };
}

// When the day's AI allowance is used up, typed items still get something: the closest entries in the City's own list,
// found by plain word matching in code (no AI, no cost). They are entries to read, not a checked answer.
function closestEntries(city, text) {
  const q = String(text ?? '').trim().slice(0, 200);
  if (!q) return [];
  const rs = openRuleset(rulesets[city]);
  return retrieve(rs, [q], 3).filter((c) => c.score >= 0.5).map(({ rule }) => ({
    ruleId: rule.id, item: rule.item, bin: rs.bins.get(rule.bin), steps: rule.instructions, collection: rule.collection ?? null, source: rs.data.source,
  }));
}

async function handleJudge(request, env, budget) {
  const { body, error } = await readBody(request);
  if (error) return json({ status: 'error', error }, 400);
  if (!rulesets[body.city]) return json({ status: 'error', error: 'Unknown city.' }, 400);
  if (!body.text && !body.imageDataUrl) return json({ status: 'error', error: 'Type or photograph an item.' }, 400);
  if (body.imageDataUrl && !/^data:image\/(jpeg|png|webp);base64,/.test(body.imageDataUrl)) return json({ status: 'error', error: 'Unsupported image.' }, 400);
  const g = await guard(request, budget);
  if (g.blocked) return json({ status: 'quota', reason: g.blocked, message: g.message, closest: g.blocked === 'day' ? closestEntries(body.city, body.text) : [] }, 429);
  const { model, finish } = makeModel(env, budget);
  try {
    // Photos live in memory for this request only.
    const result = await judge({ city: body.city, text: String(body.text ?? '').slice(0, 300), imageDataUrl: body.imageDataUrl, observation: body.observation, answers: body.answers }, { rulesets, model });
    return json(result);
  } catch (e) {
    return json({ status: 'error', error: 'The AI service did not answer. Please try again.', code: e.code ?? 'ERR' }, 502);
  } finally { await finish(); }
}

async function handleBinCheck(request, env, budget) {
  const { body, error } = await readBody(request);
  if (error) return json({ status: 'error', error }, 400);
  const items = (body.items ?? []).slice(0, 8);
  if (!rulesets[body.city] || items.length === 0) return json({ status: 'error', error: 'Choose a city and list at least one item.' }, 400);
  const g = await guard(request, budget, items.length);
  if (g.blocked) return json({ status: 'quota', reason: g.blocked, message: g.message }, 429);
  const { model, finish } = makeModel(env, budget);
  try {
    const rows = [];
    for (const [i, it] of items.entries()) {
      const answers = Object.fromEntries(Object.entries(body.answers ?? {}).filter(([k]) => k.startsWith(`${i}|`)).map(([k, v]) => [k.slice(String(i).length + 1), v]));
      const r = await judge({ city: body.city, text: String(it.text ?? '').slice(0, 200), observation: body.observations?.[i], answers }, { rulesets, model });
      if (r.status === 'ask') return json({ status: 'ask', itemIndex: i, question: { ...r.question, id: `${i}|${r.question.id}` }, observations: [...rows.map((x) => x.observation), r.observation] });
      rows.push({ index: i, text: it.text, putIn: it.bin ?? null, observation: r.observation, results: r.results });
    }
    return json({ status: 'done', rows, observations: rows.map((r) => r.observation) });
  } catch (e) {
    return json({ status: 'error', error: 'The AI service did not answer. Please try again.', code: e.code ?? 'ERR' }, 502);
  } finally { await finish(); }
}
