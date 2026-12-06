import { normalizeQuote } from './text.js';

const cache = new WeakMap();

/** Wrap a rule set JSON object with lookup tables. Rule sets are read-only. */
export function openRuleset(data) {
  if (cache.has(data)) return cache.get(data);
  const byId = new Map(data.rules.map((r) => [r.id, r]));
  const bins = new Map(data.bins.map((b) => [b.id, b]));
  const phrases = new Map(Object.entries(data.binPhrases ?? {}).map(([id, src]) => [id, new RegExp(src, 'i')]));
  const rs = { data, id: data.city, byId, bins, phrases };
  cache.set(data, rs);
  return rs;
}

/** Split an official instruction paragraph into sentences (kept verbatim, only trimmed). */
export function sentencesOf(text) {
  return normalizeQuote(text)
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Prohibitions ("must not go in the garbage") and how-to-travel sentences ("Take it to a depot") do not
// make the item's bin depend on a fact about the item, so they are not branches.
function isNotABranch(sentence) {
  return /does not accept|not accepted|\b(must not|should not|do not|does not|never|cannot|can't|not be)\b/i.test(sentence)
    || /^(take|bring|call|visit|request|consider|alternatively|check|contact|donate|book|schedule|find)\b/i.test(sentence);
}

/**
 * The branch sentences of a rule: instruction sentences that send (part of) the item to a bin
 * other than the rule's own bin. A verdict has to account for every one of them.
 * Derived by code from the official text, never by the model.
 */
export function branchesOf(rs, rule) {
  const out = [];
  for (const raw of rule.instructions) {
    for (const sentence of sentencesOf(raw)) {
      for (const [binId, re] of rs.phrases) {
        if (binId === rule.bin) continue;
        if (re.test(sentence) && !isNotABranch(sentence)) {
          // "Remove the seal and place it in the garbage" is about a part taken off; the item itself keeps its bin.
          out.push({ sentence, bin: binId, removal: /\bremov/i.test(sentence) && /\b(place|put|dispose|throw|drop)/i.test(sentence) });
          break;
        }
      }
    }
  }
  return out;
}
