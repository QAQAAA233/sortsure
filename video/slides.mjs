// Renders the still slides of the demo video (1280x720) from real project data.
//   node video/slides.mjs [--summary eval/runs/<run>/summary.json] [--url https://...] [--repo https://...]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { openRuleset } from '../core/ruleset.js';
import { verify } from '../core/verifier.js';
import { links } from '../scripts/links.mjs';
import { phrases } from '../scripts/numbers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const outDir = path.join(root, 'video/build'); mkdirSync(outDir, { recursive: true });
const toronto = openRuleset(JSON.parse(readFileSync(path.join(root, 'data/rulesets/toronto.json'), 'utf8')));
const taipei = openRuleset(JSON.parse(readFileSync(path.join(root, 'data/rulesets/taipei.json'), 'utf8')));
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const css = `*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;background:#12372a;color:#fff;font:28px/1.4 "Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 80px}
h1{font-size:50px;margin:0 0 28px;letter-spacing:.3px}h2{font-size:22px;margin:0 0 10px;color:#95d5b2;text-transform:uppercase;letter-spacing:1.2px;font-weight:600}
.row{display:flex;gap:36px}.card{flex:1;background:#fff;color:#1d2327;border-radius:18px;padding:26px 30px}.card .t{font-size:20px;color:#5b666d;margin-bottom:8px}
.card .bin{font-weight:700;font-size:34px;margin:4px 0 10px}.q{border-left:6px solid #2d6a4f;background:#f1f7f3;padding:10px 16px;border-radius:0 10px 10px 0;font-size:26px}
.ok{color:#2b8a3e;font-weight:700}.bad{color:#c92a2a;font-weight:700}.small{font-size:22px;color:#cfe8da}code{font:24px Consolas,monospace;background:#0b2a20;color:#d8f3dc;padding:2px 8px;border-radius:6px}
table{border-collapse:collapse;width:100%;font-size:30px}td,th{padding:10px 14px;text-align:left;border-bottom:1px solid #2d6a4f}td.n,th.n{text-align:right}
.big{font-size:64px;font-weight:700}`;
const page = (body) => `<!doctype html><meta charset="utf-8"><style>${css}</style><body>${body}</body>`;

const tRule = toronto.byId.get('A0800');
const tpeRule = taipei.byId.get('TPE02');
const slides = {};

slides.scale = page(`<h2>The problem, in numbers</h2><div style="display:flex;align-items:center;gap:56px"><div style="font-size:190px;font-weight:700;line-height:1;color:#95d5b2">35.4%</div><div style="font-size:38px;line-height:1.35">of what went into Toronto's blue bins in 2025 was material not meant for recycling.<p class="small" style="margin-top:18px">City of Toronto audits, 2025 weighted average. Source: City committee background file, data from Circular Materials.</p></div></div>`);

slides.problem = page(`<h2>Same question, different answer</h2><h1>Where does it go? It depends on your city.</h1>
<div class="row"><div class="card"><div class="t">Toronto, official rule ${esc(tRule.id)}</div><div class="bin">${esc(tRule.item)}</div><div class="q">${esc(tRule.official)}</div><p class="small" style="color:#5b666d">Even when the cup says "recyclable".</p></div>
<div class="card"><div class="t">臺北 Taipei, official rule ${esc(tpeRule.id)}</div><div class="bin">${esc(tpeRule.category)}</div><div class="q">${esc(tpeRule.names.slice(0, 2).join('、'))}，${esc(tpeRule.collection.text)}</div><p class="small" style="color:#5b666d">Clean foam is recycled, on three days a week.</p></div></div>`);

// A real run of the verifier on one wrong and one right proposal for the same item.
const wrong = verify(toronto, { ruleId: 'A0800', bin: 'blue', quote: 'Paper cups are recyclable if rinsed.', branches: [] }, { names: ['paper coffee cup'] });
const right = verify(toronto, { ruleId: 'A0800', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: [] }, { names: ['paper coffee cup'] });
slides.check = page(`<h2>Checked by code before you see it</h2><h1>The AI proposes. Plain code decides.</h1>
<div class="row"><div class="card"><div class="t">Proposal 1: bin = blue, quote = "Paper cups are recyclable if rinsed."</div>
${wrong.failures.map((f) => `<p class="bad">Rejected: <code>${esc(f.code)}</code></p>`).join('')}<p style="font-size:22px;color:#5b666d">The AI is told why and tries again.</p></div>
<div class="card"><div class="t">Proposal 2: bin = garbage, quote = "Place this item in the Garbage Bin."</div><p class="ok">Passed: rule exists, quote matches word for word, bin matches the rule</p><p style="font-size:22px;color:#5b666d">Only now is it shown, with the city's own words.</p></div></div>`);

let numbers = page(`<h2>Measured</h2><h1>Results appear here after the test run</h1>`);
const sumPath = arg('summary', null);
if (sumPath && existsSync(path.resolve(sumPath))) {
  const s = JSON.parse(readFileSync(path.resolve(sumPath), 'utf8'));
  const ph = phrases(s);
  const sc = s.sortsure; const alone = s.alone;
  const partial = s.questionsInSet && s.questions < s.questionsInSet;
  const isDraft = process.argv.includes('--draft');
  const headline = ph.shown === 0 ? 'No bin was shown in this run' : ph.w === 0 ? `Every bin it showed was right: ${ph.c} of ${ph.c}` : `Right bin shown ${ph.c} times out of ${ph.shown}`;
  const na = '<td class="n" style="color:#8fb3a2">n/a</td>';
  const rows = sc.stillAsking !== undefined
    ? `${sc.stillAsking ? `<tr><td>Asked a question it could not settle</td><td class="n">${sc.stillAsking}</td>${na}</tr>` : ''}${sc.referredToCity ? `<td>Pointed to the City's own page</td><td class="n">${sc.referredToCity}</td>${na}</tr>` : ''}${sc.serviceError ? `<tr><td>Service error</td><td class="n">${sc.serviceError}</td>${na}</tr>` : ''}`
    : `<tr><td>No answer (pointed to the City's page)</td><td class="n">${sc.noAnswer}</td>${na}</tr>`;
  numbers = page(`<h2>${isDraft ? 'DRAFT, development set, not the frozen test: ' : ''}Measured on ${s.questions}${partial ? ' of ' + s.questionsInSet : ''} items from Toronto's official list</h2><h1>${esc(headline)}</h1>
<table><tr><th></th><th class="n">SortSure</th><th class="n">Same AI on its own</th></tr>
<tr><td>Wrong bin shown</td><td class="n ok">${sc.wrongShown}</td><td class="n bad">${alone.wrong + alone.invalid}</td></tr>
<tr><td>Right bin shown</td><td class="n">${sc.correct}</td><td class="n">${alone.correct}</td></tr>
${rows}</table>
<p class="small" style="margin-top:6px">SortSure showed a bin for ${ph.shown} of ${s.questions} items (${ph.rate}%). The same AI answered every item, with no rules and no check.</p>
<p class="small" style="margin-top:6px">Hazardous items (batteries, bulbs, paint, devices): ${s.hazardous.questions} tested; sent to a curbside bin by SortSure ${s.hazardous.sortsureSentToCurbside}, by the same AI on its own ${s.hazardous.aloneSentToCurbside}.${partial ? ` A random ${s.questions} of the ${s.questionsInSet} items so far.` : ''}</p>`);
}
slides.numbers = numbers;

slides.close = page(`<h2>SortSure</h2><h1>Your city's own rule, quoted and checked.</h1>
<p style="font-size:34px;margin:0 0 18px">${esc(arg('url', links.url ?? ''))}</p><p class="small">Code: ${esc(arg('repo', (links.repo ?? '').replace('https://', '')))} (Apache-2.0)<br>
Rules: City of Toronto Open Data (Open Government Licence - Toronto); Taipei City Government Department of Environmental Protection (Open Government Data License v1.0)<br>
Photos: Wikimedia Commons, see data/photos/ATTRIBUTION.md. Narration: synthetic voice.</p>`);

slides.cover = `<!doctype html><meta charset="utf-8"><style>${css}body{width:1500px;height:1000px;align-items:flex-start;padding:0 120px}.logo{width:110px;height:110px;border-radius:26px;background:conic-gradient(#1d6fd6 0 33%,#2f9e44 0 66%,#3a3f47 0);margin-bottom:36px}h1{font-size:110px;margin-bottom:20px}.tag{font-size:44px;line-height:1.35;max-width:1100px;color:#d8f3dc}</style><body><div class="logo"></div><h1>SortSure</h1><div class="tag">Which bin? Your city's own rule, quoted word for word and checked by code before it is shown.</div></body>`;

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: path.join(process.env.TEMP ?? '.', 'sortsure_chrome_profile'), args: ['--no-first-run', '--disable-gpu'] });
const pg = await browser.newPage(); await pg.setViewport({ width: 1280, height: 720 });
for (const [name, html] of Object.entries(slides)) {
  await pg.setViewport(name === 'cover' ? { width: 1500, height: 1000 } : { width: 1280, height: 720 });
  await pg.setContent(html, { waitUntil: 'load' });
  await pg.screenshot({ path: path.join(outDir, `slide_${name}.png`) });
  console.log('slide', name);
}
await browser.close();
