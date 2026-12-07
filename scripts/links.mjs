// Where the live site, the public repository and the demo video are. Kept in submission/links.json, a local file
// that is not part of the public tree (the site address carries the name of the account it is hosted on).
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../submission/links.json');
export const links = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
