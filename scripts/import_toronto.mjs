// Turns the City of Toronto "Waste Wizard" open data into a SortSure rule set.
// Input : data/raw/toronto_waste_wizard.json (downloaded from open.toronto.ca, see data/raw/SOURCES.md)
// Output: data/rulesets/toronto.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawPath = path.join(root, 'data/raw/toronto_waste_wizard.json');
const raw = readFileSync(rawPath);
const items = JSON.parse(raw.toString('utf8'));

const CATEGORY_TO_BIN = {
  'blue bin': 'blue',
  'green bin': 'green',
  'garbage bin': 'garbage',
  garbage: 'garbage',
  hhw: 'hhw',
  'electronic waste': 'ewaste',
  'oversized item': 'oversized',
  depot: 'depot',
  'not accepted': 'not_accepted',
  metal: 'metal',
  'yard waste': 'yard',
  'christmas tree': 'tree',
};

const BINS = [
  { id: 'blue', label: 'Blue Bin', hint: 'Recycling', color: '#1d6fd6', icon: 'recycle' },
  { id: 'green', label: 'Green Bin', hint: 'Organics', color: '#2f9e44', icon: 'leaf' },
  { id: 'garbage', label: 'Garbage Bin', hint: 'Garbage', color: '#3a3f47', icon: 'trash' },
  { id: 'hhw', label: 'Household Hazardous Waste', hint: 'Take to a drop-off depot', color: '#d9480f', icon: 'alert' },
  { id: 'ewaste', label: 'Electronic Waste', hint: 'Electronics collection', color: '#7048e8', icon: 'plug' },
  { id: 'oversized', label: 'Oversized Item', hint: 'Set out on collection day', color: '#868e96', icon: 'box' },
  { id: 'depot', label: 'Drop-Off Depot', hint: 'Not collected at curbside', color: '#a5712e', icon: 'pin' },
  { id: 'metal', label: 'Scrap Metal', hint: 'Metal collection', color: '#5c7080', icon: 'box' },
  { id: 'yard', label: 'Yard Waste', hint: 'Seasonal yard waste collection', color: '#66a80f', icon: 'leaf' },
  { id: 'tree', label: 'Christmas Tree', hint: 'Seasonal collection', color: '#2b8a3e', icon: 'leaf' },
  { id: 'not_accepted', label: 'Not Accepted', hint: 'Not accepted in City programs', color: '#c92a2a', icon: 'x' },
];

// How each bin is named inside instruction sentences. A verdict may name a bin other than the rule's own
// category only when the quoted sentence names that bin.
// A sentence sends something to a bin only when it says "in/into/as the <bin>". Mentions of where to set
// an item out or which depot to visit are procedure, not a bin choice.
const BIN_PHRASES = {
  blue: /\b(?:in|into|to) (?:the )?blue bin\b/i,
  green: /\b(?:in|into|to) (?:the )?green bin\b/i,
  garbage: /\b(?:in|into|to|as) (?:the )?(?:garbage|trash)\b/i,
  hhw: /\b(?:as|to|under) (?:the )?(?:household hazardous waste|HHW)\b/i,
  ewaste: /\b(?:as|to) (?:the )?(?:electronic waste|e-waste)\b/i,
};

const rules = items.map((it) => {
  const key = it.category.trim().toLowerCase();
  const bin = CATEGORY_TO_BIN[key];
  if (!bin) throw new Error(`Unmapped category: ${it.category} (${it.id})`);
  const instructions = it.instructions.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return {
    id: it.id,
    bin,
    item: it.item.trim(),
    names: it.item.split('/').map((s) => s.trim()).filter(Boolean),
    category: it.category.trim(),
    instructions,
    official: instructions.join(' '),
  };
});

const ids = new Set(rules.map((r) => r.id));
if (ids.size !== rules.length) throw new Error('Duplicate rule ids');

const sha256 = createHash('sha256').update(raw).digest('hex');
const out = {
  city: 'toronto',
  name: 'Toronto, Canada',
  language: 'en',
  source: {
    publisher: 'City of Toronto',
    title: 'Waste Wizard Data from TOwaste App (Waste Wizard lookup table)',
    url: 'https://open.toronto.ca/dataset/waste-wizard-lookup-table/',
    license: 'Open Government Licence - Toronto',
    licenseUrl: 'https://open.toronto.ca/open-data-license/',
    dataVersion: '2023-11-27',
    retrievedOn: '2026-12-06',
    rawFile: 'data/raw/toronto_waste_wizard.json',
    rawSha256: sha256,
  },
  whenUnsure: {
    text: 'Ask the Waste Wizard to find out where and how to properly dispose of an item.',
    url: 'https://www.toronto.ca/services-payments/recycling-organics-garbage/houses/what-goes-in-my-garbage-bin/',
    note: 'Quoted from the City of Toronto page "What Goes in the Garbage Bin?" (read 2026-12-06). The City does not say to put unsure items in the garbage.',
  },
  bins: BINS,
  binPhrases: Object.fromEntries(Object.entries(BIN_PHRASES).map(([k, v]) => [k, v.source])),
  ruleCount: rules.length,
  rules,
};
writeFileSync(path.join(root, 'data/rulesets/toronto.json'), JSON.stringify(out));
console.log(`toronto: ${rules.length} rules, sha256 ${sha256.slice(0, 12)}`);
