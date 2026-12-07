// Carries the frozen test on after submission. The snapshot (eval/runs/test-final) stays exactly as it was;
// this copies its answers into eval/runs/test-extended, runs the questions that are still open (in the same fixed order,
// with the same code), and publishes the result as its own section of the results page.
//   node scripts/extend_eval.mjs            (then: node scripts/release.mjs --only deploy, then --only verify)
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'eval/runs/test-final');
const to = path.join(root, 'eval/runs/test-extended');
if (!existsSync(path.join(from, 'results.jsonl'))) throw new Error('There is no snapshot run to extend (eval/runs/test-final/results.jsonl).');
mkdirSync(to, { recursive: true });
if (!existsSync(path.join(to, 'results.jsonl'))) copyFileSync(path.join(from, 'results.jsonl'), path.join(to, 'results.jsonl'));
const run = (script, ...args) => { const r = spawnSync(process.execPath, ['--use-system-ca', path.join(root, script), ...args], { cwd: root, stdio: 'inherit' }); if (r.status !== 0) process.exit(r.status ?? 1); };
run('eval/run_eval.mjs', '--set', 'test', '--out', to, '--stop-at', '8000');
run('scripts/finalize_eval.mjs', to, '--as', 'extended');
