// Collects the screenshots Devpost asks for into submission/out/screenshots/, from the live site and the video build.
//   node scripts/screenshots.mjs <site-url>
// Run after `capture` (phone shots of real answers), `video` (slides) and `deploy` (the results page is shot from the live site).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2];
if (!url) throw new Error('Usage: node scripts/screenshots.mjs <site-url>');
const build = path.join(root, 'video/build');
const out = path.join(root, 'submission/out/screenshots'); mkdirSync(out, { recursive: true });

const copies = [
  ['shot_toronto_question.png', '01_follow_up_question.png'],
  ['shot_toronto.png', '02_answer_with_city_wording.png'],
  ['shot_taipei.png', '03_taipei_collection_days.png'],
  ['slide_check.png', '04_code_check_rejects_a_proposal.png'],
  ['shot_bincheck.png', '05_check_my_bin.png'],
  ['slide_problem.png', '00_same_item_two_cities.png'],
];
const missing = [];
for (const [from, to] of copies) {
  if (existsSync(path.join(build, from))) copyFileSync(path.join(build, from), path.join(out, to)); else missing.push(from);
}

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: path.join(process.env.TEMP ?? '.', 'sortsure_chrome_profile'), args: ['--no-first-run', '--disable-gpu'] });
const page = await browser.newPage();
await page.setViewport({ width: 414, height: 736, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(`${url.replace(/\/$/, '')}/eval.html`, { waitUntil: 'networkidle0' });
await page.screenshot({ path: path.join(out, '06_results_page.png'), fullPage: true });
await browser.close();
console.log('screenshots in', path.relative(root, out), missing.length ? `(missing from the build: ${missing.join(', ')})` : '');
