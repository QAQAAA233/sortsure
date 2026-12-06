import { normalizeQuote, tokenize } from './text.js';
import { branchesOf } from './ruleset.js';

/**
 * The verifier is plain code. It never calls a model. It answers one question about a proposed
 * verdict for one component of the user's item: "may this be shown?".
 *
 * proposal = {
 *   ruleId, bin, quote,
 *   branches: [{ quote, applies: true | false | 'other_part', evidence?: { feature, value } }]
 * }
 * facts = { names: [..], features: { key: true|false|string|null }, answers: { key: value } }
 *
 * Returns { ok: true, rule, branches } or { ok: false, failures: [{ code, detail }] }.
 */
export const MIN_QUOTE_CHARS = 4;

export function verify(rs, proposal, facts) {
  const failures = [];
  const fail = (code, detail) => failures.push({ code, detail });

  const rule = rs.byId.get(proposal?.ruleId);
  if (!rule) {
    fail('RULE_NOT_FOUND', `Rule "${proposal?.ruleId}" is not in the ${rs.id} rule set.`);
    return { ok: false, failures };
  }

  const official = normalizeQuote(rule.official);
  const quote = normalizeQuote(proposal.quote);
  if (quote.length < MIN_QUOTE_CHARS || !official.includes(quote)) {
    fail('QUOTE_NOT_VERBATIM', `The quote is not a word-for-word part of rule ${rule.id}. Quote only text that appears in the rule.`);
  }

  if (!rs.bins.has(proposal.bin)) {
    fail('BIN_UNKNOWN', `"${proposal.bin}" is not a bin of ${rs.id}.`);
  }

  // Relevance: the rule has to be about the thing the user has.
  const nameTokens = new Set((facts.names ?? []).flatMap((n) => tokenize(n)));
  const ruleTokens = new Set([...rule.names, rs.id === 'taipei' ? quote : ''].flatMap((n) => tokenize(n)));
  const shared = [...nameTokens].filter((t) => ruleTokens.has(t));
  if (nameTokens.size > 0 && shared.length === 0) {
    fail('RULE_UNRELATED', `Rule ${rule.id} ("${rule.item}") shares no wording with the item (${(facts.names ?? []).join(', ')}).`);
  }

  // Every branch of the rule has to be accounted for, with evidence the code can look up.
  const branches = branchesOf(rs, rule);
  const given = new Map((proposal.branches ?? []).map((b) => [normalizeQuote(b.quote), b]));
  const known = { ...(facts.features ?? {}), ...(facts.answers ?? {}) };
  const applied = [];
  for (const br of branches) {
    if (br.removal) continue;
    const res = given.get(br.sentence);
    if (!res) {
      fail('BRANCH_UNRESOLVED', `Rule ${rule.id} says: "${br.sentence}". Say whether this applies, using the quote as written.`);
      continue;
    }
    if (res.applies === 'other_part') continue;
    if (res.applies !== true && res.applies !== false) {
      fail('BRANCH_UNRESOLVED', `Branch "${br.sentence}" needs applies true, false or other_part.`);
      continue;
    }
    const ev = res.evidence;
    if (!ev || !(ev.feature in known) || known[ev.feature] === null || known[ev.feature] === undefined) {
      fail('BRANCH_EVIDENCE_MISSING', `Branch "${br.sentence}" has no observed or answered fact behind it. Do not claim true or false without a fact listed in KNOWN FACTS. Answer applies "unknown" with a yes/no question, or applies "other_part" if the sentence is about a different thing than this item (another item, a removable part).`);
      continue;
    }
    // The fact has to be about what the sentence talks about: its name shares a word with the sentence.
    const sentenceTokens = new Set(tokenize(br.sentence));
    if (!tokenize(String(ev.feature).replace(/[_-]+/g, ' ')).some((t) => sentenceTokens.has(t))) {
      fail('BRANCH_EVIDENCE_UNRELATED', `Fact "${ev.feature}" does not appear to be what "${br.sentence}" is about. Name the fact with a word from the sentence.`);
      continue;
    }
    // A fact backs a branch when it was seen or answered; the model states which value that fact supports.
    if (known[ev.feature] !== ev.value) {
      fail('BRANCH_EVIDENCE_MISMATCH', `Fact "${ev.feature}" is ${JSON.stringify(known[ev.feature])}, not ${JSON.stringify(ev.value)}.`);
      continue;
    }
    if (res.applies) applied.push(br);
  }

  if (rs.bins.has(proposal.bin)) {
    const expected = applied.length > 0 ? new Set(applied.map((b) => b.bin)) : new Set([rule.bin]);
    if (!expected.has(proposal.bin)) {
      fail('BIN_DISAGREES_WITH_RULE', `With the facts given, rule ${rule.id} sends this to ${[...expected].join(' or ')}, not ${proposal.bin}.`);
    }
  }

  return failures.length ? { ok: false, failures } : { ok: true, rule, branches: applied };
}
