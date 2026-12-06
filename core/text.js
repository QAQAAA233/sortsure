// Text helpers shared by the importer, the retriever and the verifier.

/** Collapse whitespace and unify quotes/dashes so a quote can be compared to the official text. */
export function normalizeQuote(s) {
  return String(s ?? '')
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'or', 'for', 'to', 'in', 'with', 'from', 'my', 'this', 'that', 'is', 'it', 'on', 'used', 'old', 'empty', 'clean']);

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** Latin words (lower-cased, lightly stemmed) plus CJK character bigrams and single characters. */
export function tokenize(s) {
  const text = normalizeQuote(s).toLowerCase();
  const out = [];
  for (const m of text.matchAll(/[a-z0-9]+/g)) {
    const w = stem(m[0]);
    if (w.length > 1 && !STOP.has(w)) out.push(w);
  }
  for (const run of text.matchAll(/[\u3400-\u9fff]+/g)) {
    const chars = [...run[0]];
    for (let i = 0; i < chars.length; i++) {
      if (chars.length === 1) out.push(chars[i]);
      if (i + 1 < chars.length) out.push(chars[i] + chars[i + 1]);
    }
  }
  return out;
}
