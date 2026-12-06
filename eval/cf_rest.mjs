// REST runner for Workers AI, used by local evaluation only (the public site uses the Worker's AI binding).
// Reads the existing Wrangler login; no key is printed or stored.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const API = 'https://api.cloudflare.com/client/v4';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function configPath() {
  const candidates = [path.join(homedir(), '.wrangler', 'config', 'default.toml')];
  if (process.env.APPDATA) candidates.push(path.join(process.env.APPDATA, 'xdg.config', '.wrangler', 'config', 'default.toml'));
  return candidates.find(existsSync);
}
function readToken() {
  const f = configPath();
  if (!f) throw new Error('No Wrangler login found. Run: wrangler login');
  const s = readFileSync(f, 'utf8');
  return { token: s.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1], expiry: Date.parse(s.match(/^expiration_time\s*=\s*"([^"]+)"/m)?.[1] ?? 0) };
}

export function refreshLogin() {
  // `wrangler whoami` refreshes an expired OAuth token as a side effect.
  spawnSync(process.execPath, ['--use-system-ca', path.join(root, 'node_modules/wrangler/bin/wrangler.js'), 'whoami'], { stdio: 'ignore' });
}

export async function createRest({ record = () => {} } = {}) {
  let { token, expiry } = readToken();
  if (!token || expiry < Date.now() + 60_000) { refreshLogin(); ({ token, expiry } = readToken()); }
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  // OAuth tokens last about an hour; on a 401 the login is refreshed once and the call repeated.
  function renew() { refreshLogin(); const t = readToken(); headers.Authorization = `Bearer ${t.token}`; }
  const accounts = (await (await fetch(`${API}/accounts`, { headers })).json()).result ?? [];
  const account = process.env.CLOUDFLARE_ACCOUNT_ID ? accounts.find((a) => a.id === process.env.CLOUDFLARE_ACCOUNT_ID) : accounts.length === 1 ? accounts[0] : null;
  if (!account) throw new Error('Could not pick a unique Cloudflare account; set CLOUDFLARE_ACCOUNT_ID.');
  const accountId = account.id;

  async function usageToday() {
    const day = new Date().toISOString().slice(0, 10);
    const query = `query { viewer { accounts(filter: {accountTag: "${accountId}"}) { aiInferenceAdaptiveGroups(limit: 1, filter: { datetime_geq: "${day}T00:00:00Z", datetime_lt: "${new Date().toISOString()}" }) { count sum { totalNeurons } } } } }`;
    let resp = await fetch(`${API}/graphql`, { method: 'POST', headers, body: JSON.stringify({ query }) });
    if (resp.status === 401) { renew(); resp = await fetch(`${API}/graphql`, { method: 'POST', headers, body: JSON.stringify({ query }) }); }
    const r = await resp.json();
    const rows = r.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups;
    if (!rows) throw new Error('Could not read today\'s Workers AI usage.');
    return { neurons: rows[0]?.sum.totalNeurons ?? 0, calls: rows[0]?.count ?? 0 };
  }

  async function run(modelId, input) {
    const t0 = Date.now();
    let res = await fetch(`${API}/accounts/${accountId}/ai/run/${modelId}`, { method: 'POST', headers, body: JSON.stringify(input), signal: AbortSignal.timeout(90_000) });
    if (res.status === 401) { renew(); res = await fetch(`${API}/accounts/${accountId}/ai/run/${modelId}`, { method: 'POST', headers, body: JSON.stringify(input), signal: AbortSignal.timeout(90_000) }); }
    const env = await res.json();
    record({ kind: 'http', modelId, status: res.status, ms: Date.now() - t0, errors: env.errors?.map((e) => e.code), usage: env.result?.usage });
    if (!res.ok || !env.success) {
      const codes = env.errors?.map((e) => e.code).join(',');
      const e = new Error(`Workers AI HTTP ${res.status} (${codes})`);
      e.free = env.errors?.some((x) => x.code === 3036 || x.code === 5035);
      throw e;
    }
    return env.result;
  }
  return { run, usageToday };
}
