import { tokenize } from './text.js';

const indexCache = new WeakMap();

function buildIndex(rs) {
  const docs = rs.data.rules.map((rule) => ({
    rule,
    names: rule.names.map((n) => new Set(tokenize(n))).filter((s) => s.size > 0),
  }));
  const df = new Map();
  for (const d of docs) {
    const seen = new Set();
    for (const n of d.names) for (const t of n) seen.add(t);
    for (const t of seen) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const N = docs.length;
  const idf = (t) => Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
  return { docs, idf };
}

/**
 * Deterministic candidate retrieval: weighted token overlap between the observed names of the item
 * and each rule's item names. Returns the best `k` rules, best first (all of them for tiny rule sets).
 */
export function retrieve(rs, queries, k = 20) {
  if (!indexCache.has(rs)) indexCache.set(rs, buildIndex(rs));
  const { docs, idf } = indexCache.get(rs);
  const qsets = queries.map((q) => new Set(tokenize(q))).filter((s) => s.size > 0);
  const scored = docs.map(({ rule, names }) => {
    let best = 0;
    for (const q of qsets) {
      for (const n of names) {
        let hit = 0; let nMass = 0; let qMass = 0;
        for (const t of n) nMass += idf(t);
        for (const t of q) { const w = idf(t); qMass += w; if (n.has(t)) hit += w; }
        if (hit === 0) continue;
        // Dice-style overlap on idf mass, so "paper coffee cup" prefers "paper coffee cups" over "paper".
        const s = (2 * hit) / (nMass + qMass);
        if (s > best) best = s;
      }
    }
    return { rule, score: best };
  });
  scored.sort((a, b) => b.score - a.score || a.rule.id.localeCompare(b.rule.id));
  if (docs.length <= k) return scored;
  return scored.slice(0, k);
}
