// Records the live site as phone-sized clips for the demo video.
//   node video/capture.mjs <site-url> <scenario.json>     scenario = [{ id, steps: [...] }]
// step kinds: {type:[selector,text]} {click:selector} {upload:[selector,file]} {select:[selector,value]}
//             {wait:ms} {waitFor:selector} {answer:true|false}   (answer = press Yes/No on the question card)
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [url, scenarioFile] = process.argv.slice(2);
const scenes = JSON.parse(readFileSync(path.resolve(scenarioFile), 'utf8'));
const outDir = path.join(root, 'video/build'); mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: path.join(process.env.TEMP ?? '.', 'sortsure_chrome_profile'), args: ['--no-first-run', '--disable-gpu'] });
for (const scene of scenes) {
  const page = await browser.newPage();
  await page.setViewport({ width: 414, height: 736, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear()); // every clip starts from a clean browser: Toronto, no saved choices
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(600);
  const rec = await page.screencast({ path: path.join(outDir, `clip_${scene.id}.webm`), scale: 2, quality: 40 });
  await sleep(800);
  let questionShot = false;
  for (const step of scene.steps) {
    if (step.type) { await page.click(step.type[0]); await page.type(step.type[0], step.type[1], { delay: 70 }); }
    else if (step.click) { await page.click(step.click); }
    else if (step.upload) { const h = await page.$(step.upload[0]); await h.uploadFile(path.resolve(root, step.upload[1])); }
    else if (step.select) { await page.select(step.select[0], step.select[1]); }
    else if (step.wait) { await sleep(step.wait); }
    else if (step.waitFor) { await page.waitForSelector(step.waitFor, { timeout: 120000 }); }
    else if (step.answer !== undefined) { await page.evaluate((v) => { const b = [...document.querySelectorAll('#question button')].find((x) => x.textContent === (v ? 'Yes' : 'No')); b.click(); }, step.answer); }
    else if (step.settle) {
      // wait for an answer; if a yes/no question shows up first, press the given answer and keep waiting
      const sel = step.settle.bin ? '#binResults .sum, #binQuestion:not([hidden]) button' : '#results .card, #question:not([hidden]) button';
      for (let i = 0; i < 4; i++) {
        await page.waitForSelector(sel, { timeout: 120000 });
        const asked = await page.evaluate((bin) => { const q = document.querySelector(bin ? '#binQuestion:not([hidden])' : '#question:not([hidden])'); return !!q; }, !!step.settle.bin);
        if (!asked) break;
        if (!questionShot) { questionShot = true; await sleep(700); await page.screenshot({ path: path.join(outDir, `shot_${scene.id}_question.png`) }); }
        await sleep(2500);
        await page.evaluate((v, bin) => { const q = document.querySelector(bin ? '#binQuestion' : '#question'); [...q.querySelectorAll('button')].find((x) => x.textContent === (v ? 'Yes' : 'No')).click(); }, step.settle.answer, !!step.settle.bin);
        await sleep(1500);
      }
    }
    else if (step.clearTyped) { await page.evaluate((sel) => { document.querySelector(sel).value = ''; }, step.clearTyped); }
    else if (step.scroll !== undefined) { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), step.scroll); }
    await sleep(step.pause ?? 500);
  }
  await sleep(1500);
  await rec.stop();
  await page.screenshot({ path: path.join(outDir, `shot_${scene.id}.png`) });
  await page.close();
  console.log('clip', scene.id);
}
await browser.close();
