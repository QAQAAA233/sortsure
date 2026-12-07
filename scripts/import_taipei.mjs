// Turns the Taipei "資源回收分類方式" open data (data.gov.tw 121240) into a SortSure rule set.
// Input : data/raw/taipei_raw.csv (Big5, 11 rows)   Output: data/rulesets/taipei.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = readFileSync(path.join(root, 'data/raw/taipei_raw.csv'));
const text = new TextDecoder('big5').decode(raw);

function parseCsv(src) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
}

const [header, ...body] = parseCsv(text);
const col = Object.fromEntries(header.map((h, i) => [h.replace(/^\uFEFF/, ''), i]));
for (const need of ['序號', '大類別', '子類別', '說明', '回收時間']) if (!(need in col)) throw new Error(`missing column ${need}`);

const DAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7 };
function parseDays(s) {
  const m = s.match(/星期([一二三四五六日、]+)回收/);
  return m ? [...m[1]].filter((c) => DAY[c]).map((c) => DAY[c]) : [];
}

// Bin identity is the row's own 大類別/子類別 pair, nothing invented.
const BIN_BY_SUB = {
  '一般類資源物': { id: 'general', label: '一般類資源物 (General recyclables)', color: '#1d6fd6', icon: 'recycle' },
  '乾淨保麗龍類': { id: 'foam', label: '乾淨保麗龍類 (Clean foam)', color: '#0b7285', icon: 'recycle' },
  '乾淨舊衣類': { id: 'clothes', label: '乾淨舊衣類 (Clean used clothes)', color: '#a5712e', icon: 'recycle' },
  '廢紙類': { id: 'paper', label: '廢紙類 (Paper)', color: '#2b6cb0', icon: 'recycle' },
  '塑膠袋類': { id: 'bags', label: '塑膠袋類 (Plastic bags)', color: '#364fc7', icon: 'recycle' },
  '舊書': { id: 'books', label: '舊書 (Used books)', color: '#862e9c', icon: 'recycle' },
  '照明燈管、電池、廢油類': { id: 'hazard', label: '照明燈管、電池、廢油類 (Lamps, batteries, waste oil)', color: '#d9480f', icon: 'alert' },
  '廚餘類': { id: 'food', label: '廚餘類 (Food waste)', color: '#2f9e44', icon: 'leaf' },
  '大型家具、家電暨四機類': { id: 'bulky', label: '大型家具、家電暨四機類 (Furniture and large appliances)', color: '#868e96', icon: 'box' },
  '不可回收': { id: 'notrecyclable', label: '不可回收 (Not recyclable)', color: '#3a3f47', icon: 'trash' },
};

const GLOSS = JSON.parse(readFileSync(new URL('../data/taipei_gloss.json', import.meta.url), 'utf8'));
const bins = new Map();
const rules = body.map((r, n) => {
  const sub = r[col['子類別']].trim();
  const big = r[col['大類別']].trim();
  const bin = BIN_BY_SUB[sub];
  if (!bin) throw new Error(`Unmapped subcategory ${sub}`);
  bins.set(bin.id, { ...bin, hint: big });
  const desc = r[col['說明']].trim();
  const when = r[col['回收時間']].trim();
  const phrases = desc.split(/[、，,；;。（）()]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  return {
    id: `TPE${String(r[col['序號']]).padStart(2, '0')}`,
    bin: bin.id,
    item: `${big}／${sub}`,
    names: phrases,
    category: `${big}／${sub}`,
    instructions: [desc],
    official: `${desc} ${when}`,
    collection: { text: when, days: parseDays(when), recyclable: when !== '不可回收' },
    gloss: GLOSS[`TPE${String(r[col['序號']]).padStart(2, '0')}`] ?? null,   // our English reading of the rule, shown under the official wording
  };
});

const out = {
  city: 'taipei',
  name: '臺北市 Taipei, Taiwan',
  language: 'zh',
  source: {
    publisher: '臺北市政府環境保護局 Taipei City Government, Department of Environmental Protection',
    title: '臺北市資源回收分類方式',
    url: 'https://data.gov.tw/dataset/121240',
    license: '政府資料開放授權條款－第1版 Open Government Data License, version 1.0',
    licenseUrl: 'https://data.gov.tw/license',
    dataVersion: '2026-11-26 (data.gov.tw modifiedDate)',
    retrievedOn: '2026-12-06',
    rawFile: 'data/raw/taipei_raw.csv',
    rawSha256: createHash('sha256').update(raw).digest('hex'),
  },
  whenUnsure: {
    text: '本資料集沒有收錄這個品項。請向臺北市政府環境保護局查詢。 This item is not in the City data set; ask the Taipei Department of Environmental Protection.',
    url: 'https://data.gov.tw/dataset/121240',
    note: 'Our wording; the data set itself gives no instruction for unlisted items.',
  },
  bins: [...bins.values()],
  binPhrases: {},
  ruleCount: rules.length,
  rules,
};
writeFileSync(path.join(root, 'data/rulesets/taipei.json'), JSON.stringify(out));
console.log(`taipei: ${rules.length} rules`);
for (const r of rules) console.log(r.id, r.bin, JSON.stringify(r.collection.days), r.names.length);
