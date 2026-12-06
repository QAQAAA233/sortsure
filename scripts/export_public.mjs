// Builds the public repository tree: copies the project (minus local-only files) into a fresh folder,
// starts a new git history with one author identity, and scans files and history.
// Usage: node scripts/export_public.mjs <target-dir> "<author name>" "<author email>" ["<commit message>"]
import { cpSync, mkdirSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [target, name, email, message = 'SortSure'] = process.argv.slice(2);
if (!target || !name || !email) { console.error('usage: export_public.mjs <target> <name> <email> [message]'); process.exit(2); }
const out = path.resolve(target);
const SKIP = new Set(['node_modules', '.wrangler', '.git', 'runs_private', 'build', 'account_info.mjs', 'plan_info.mjs', 'vision_test_report.json', 'scan_public.mjs']);
if (existsSync(out)) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(root, out, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });

const git = (...a) => execFileSync('git', ['-C', out, ...a], { encoding: 'utf8' });
git('init', '-q', '-b', 'main');
git('config', 'user.name', name);
git('config', 'user.email', email);
git('add', '-A');
git('commit', '-q', '-m', message);
console.log(git('log', '--format=%an <%ae> %s').trim());
console.log(execFileSync(process.execPath, [path.join(root, 'scripts/scan_public.mjs'), out, '--history'], { encoding: 'utf8' }));
