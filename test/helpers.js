import { readFileSync } from 'node:fs';
export const toronto = JSON.parse(readFileSync(new URL('../data/rulesets/toronto.json', import.meta.url), 'utf8'));
export const taipei = JSON.parse(readFileSync(new URL('../data/rulesets/taipei.json', import.meta.url), 'utf8'));
export const rulesets = { toronto, taipei };
