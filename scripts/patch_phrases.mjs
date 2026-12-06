import { readFileSync, writeFileSync } from 'node:fs';
const f = new URL('./import_toronto.mjs', import.meta.url);
let s = readFileSync(f, 'utf8');
const a = s.indexOf('const BIN_PHRASES = {');
const b = s.indexOf('};', a) + 2;
const block = String.raw`// A sentence sends something to a bin only when it says "in/into/as the <bin>". Mentions of where to set
// an item out or which depot to visit are procedure, not a bin choice.
const BIN_PHRASES = {
  blue: /\b(?:in|into|to) (?:the )?blue bin\b/i,
  green: /\b(?:in|into|to) (?:the )?green bin\b/i,
  garbage: /\b(?:in|into|to|as) (?:the )?(?:garbage|trash)\b/i,
  hhw: /\b(?:as|to|under) (?:the )?(?:household hazardous waste|HHW)\b/i,
  ewaste: /\b(?:as|to) (?:the )?(?:electronic waste|e-waste)\b/i,
};`;
s = s.slice(0, a) + block + s.slice(b);
writeFileSync(f, s);
