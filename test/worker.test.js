import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { Budget } from '../src/budget.js';

// In-memory stand-ins for the Durable Object storage and the AI binding.
function makeEnv(aiScript) {
  const store = new Map();
  const storage = { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); } };
  const budget = new Budget({ storage });
  const queue = [...aiScript];
  return {
    store,
    ASSETS: { fetch: async () => new Response('asset') },
    BUDGET: { idFromName: () => 'x', get: () => ({ fetch: (url, init) => budget.fetch(new Request(url, init)) }) },
    AI: { run: async () => { if (!queue.length) throw new Error('no scripted AI answer'); return queue.shift(); } },
  };
}
const reply = (obj, neurons = 10) => ({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: { neurons } });
const post = (path, body, ip = '1.1.1.1') => new Request(`https://x${path}`, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(body) });

test('cities and status are served', async () => {
  const env = makeEnv([]);
  const cities = await (await worker.fetch(new Request('https://x/api/cities'), env)).json();
  assert.deepEqual(cities.map((c) => c.id), ['toronto', 'taipei']);
  const st = await (await worker.fetch(new Request('https://x/api/status'), env)).json();
  assert.equal(st.live, true);
});

test('static assets go to the asset binding', async () => {
  const r = await worker.fetch(new Request('https://x/index.html'), makeEnv([]));
  assert.equal(await r.text(), 'asset');
});

test('a judgment runs end to end and neurons are counted', async () => {
  const env = makeEnv([
    reply({ components: [{ name: 'paper cup', names: ['hot drink paper cup'], features: {} }] }, 5),
    reply({ action: 'verdict', rule_id: 'A0800', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: [] }, 20),
  ]);
  const res = await worker.fetch(post('/api/judge', { city: 'toronto', text: 'coffee cup' }), env);
  const body = await res.json();
  assert.equal(body.status, 'done');
  assert.equal(body.results[0].bin.id, 'garbage');
  const day = new Date().toISOString().slice(0, 10);
  assert.equal(env.store.get(`n:${day}`), 25);
});

test('bad input is refused before any AI call', async () => {
  const env = makeEnv([]);
  assert.equal((await worker.fetch(post('/api/judge', { city: 'paris', text: 'x' }), env)).status, 400);
  assert.equal((await worker.fetch(post('/api/judge', { city: 'toronto' }), env)).status, 400);
  assert.equal((await worker.fetch(post('/api/judge', { city: 'toronto', imageDataUrl: 'data:text/html;base64,AAAA' }), env)).status, 400);
});

test('the daily allowance stops new judgments', async () => {
  const env = makeEnv([]);
  const day = new Date().toISOString().slice(0, 10);
  env.store.set(`n:${day}`, 9000);
  const res = await worker.fetch(post('/api/judge', { city: 'toronto', text: 'cup' }), env);
  assert.equal(res.status, 429);
  assert.equal((await res.json()).status, 'quota');
});

test('one visitor is limited per day', async () => {
  const env = makeEnv([]);
  let last;
  for (let i = 0; i < 26; i++) last = await worker.fetch(post('/api/judge', { city: 'toronto', text: 'cup' }, '9.9.9.9'), env);
  assert.equal(last.status, 429);
  assert.equal((await last.json()).reason, 'visitor');
});

test('the evaluation script and the site share one counter, guarded by a token', async () => {
  const env = makeEnv([]); env.ADMIN_TOKEN = 'secret';
  const day = new Date().toISOString().slice(0, 10);
  const call = (p, token, body) => worker.fetch(new Request('https://x' + p, { method: 'POST', headers: token ? { 'X-Admin-Token': token } : {}, body: JSON.stringify(body ?? {}) }), env);
  assert.equal((await call('/api/_admin/floor', 'wrong', { neurons: 5 })).status, 404);
  assert.equal((await call('/api/_admin/floor', null, { neurons: 5 })).status, 404);
  assert.equal((await (await call('/api/_admin/floor', 'secret', { neurons: 8950 })).json()).neurons, 8950);
  assert.equal((await (await call('/api/_admin/floor', 'secret', { neurons: 100 })).json()).neurons, 8950); // never lowers
  const st = await (await worker.fetch(new Request('https://x/api/status'), env)).json();
  assert.equal(st.live, true);
  await call('/api/_admin/add', 'secret', { neurons: 100 });
  const res = await worker.fetch(post('/api/judge', { city: 'toronto', text: 'cup' }), env);
  assert.equal(res.status, 429);
  assert.equal(env.store.get('n:' + day), 9050);
});
