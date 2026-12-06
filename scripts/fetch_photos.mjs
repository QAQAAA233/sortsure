// Downloads a small set of openly licensed photos from Wikimedia Commons for the vision test and the demo.
// Keeps only files whose licence is CC0, public domain, CC BY or CC BY-SA, and writes data/photos/ATTRIBUTION.md.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'data/photos'); mkdirSync(dir, { recursive: true });
const TERMS = JSON.parse(process.argv[2] ?? 'null') ?? [
  ['paper coffee cup', 'disposable paper coffee cup with lid'],
  ['black plastic lid', 'black plastic coffee cup lid'],
  ['foam takeout box', 'styrofoam takeout container'],
  ['pizza box', 'pizza box cardboard'],
  ['plastic bottle', 'empty plastic water bottle'],
  ['glass jar', 'empty glass jar'],
  ['aluminum can', 'aluminium drink can'],
  ['banana peel', 'banana peel'],
  ['lithium battery', 'lithium ion battery'],
  ['power bank', 'power bank portable charger'],
  ['light bulb', 'compact fluorescent lamp'],
  ['plastic bag', 'plastic shopping bag'],
  ['newspaper', 'newspaper stack'],
  ['cardboard box', 'flattened cardboard box'],
  ['yogurt cup', 'plastic yogurt cup'],
  ['chip bag', 'potato chip bag'],
  ['milk carton', 'milk carton'],
  ['old phone', 'old mobile phone'],
  ['egg carton', 'egg carton'],
  ['paper cup sleeve', 'coffee cup sleeve'],
  ['takeout food container', 'plastic takeout food container'],
  ['aerosol can', 'aerosol spray can'],
  ['paint can', 'paint can'],
  ['chopsticks', 'disposable chopsticks'],
  ['plastic straw', 'plastic drinking straw'],
  ['tea bag', 'used tea bag'],
  ['bubble tea cup', 'bubble tea plastic cup'],
  ['broken ceramic plate', 'broken ceramic plate'],
  ['cooking oil bottle', 'cooking oil bottle'],
  ['old t-shirt', 'folded t-shirt'],
];
const OK = /^(CC0|Public domain|PD|CC BY(?:-SA)?(?: [\d.]+)?)/i;
const rows = [];
const usedTitles = new Set();
for (const [label, query] of TERMS) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=12&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|extmetadata|mime|size&iiurlwidth=800&origin=*`;
  let data;
  for (let attempt = 0; attempt < 4 && !data; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'SortSure-student-project/0.1 (open data hackathon)' } });
    try { data = JSON.parse(await res.text()); } catch { await new Promise((r) => setTimeout(r, 30_000)); }
  }
  if (!data) { console.log('api refused', label); continue; }
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => a.index - b.index);
  let picked = null;
  for (const p of pages) {
    const ii = p.imageinfo?.[0]; if (!ii || !/jpeg|png/.test(ii.mime)) continue;
    const m = ii.extmetadata ?? {};
    const lic = m.LicenseShortName?.value ?? '';
    if (!OK.test(lic)) continue;
    if (ii.width < 500 || ii.height < 400) continue;
    if (usedTitles.has(p.title)) continue;
    usedTitles.add(p.title);
    picked = { title: p.title, lic, author: (m.Artist?.value ?? '').replace(/<[^>]+>/g, '').trim().slice(0, 80), page: ii.descriptionurl, thumb: ii.thumburl };
    break;
  }
  if (!picked) { console.log('no photo for', label); continue; }
  const img = await fetch(picked.thumb, { headers: { 'User-Agent': 'SortSure-student-project/0.1 (open data hackathon)' } });
  if (!img.ok) { console.log('download failed', label, img.status); continue; }
  const file = `${label.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}.jpg`;
  writeFileSync(path.join(dir, file), Buffer.from(await img.arrayBuffer()));
  rows.push({ label, file, ...picked });
  console.log('ok', label, picked.lic, picked.title);
  await new Promise((r) => setTimeout(r, 5000));
}
writeFileSync(path.join(dir, 'photos.json'), JSON.stringify(rows, null, 1));
writeFileSync(path.join(dir, 'ATTRIBUTION.md'), '# Photo credits (Wikimedia Commons)\n\n| File | What | Title on Commons | Author | Licence | Page |\n|---|---|---|---|---|---|\n' + rows.map((r) => `| ${r.file} | ${r.label} | ${r.title} | ${r.author || 'see page'} | ${r.lic} | ${r.page} |`).join('\n') + '\n');
console.log(rows.length, 'photos');
