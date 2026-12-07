import { openRuleset, branchesOf } from './ruleset.js';
import { normalizeQuote } from './text.js';
import { retrieve } from './retrieve.js';
import { verify } from './verifier.js';
import { observeMessages, chooseMessages, inspectMessages } from './prompts.js';

export const LIMITS = { rounds: 4, maxComponents: 8, candidates: 16, questions: 2 };

/**
 * judge: one request in, a status out.
 *   status 'ask'   -> one yes/no question for the person (resend the request with the answer added)
 *   status 'done'  -> one result per component: verified answer, or no answer (abstain)
 *
 * request = { city, text?, imageDataUrl?, observation?, answers? }
 * deps    = { rulesets: { toronto, taipei }, model, record? }
 */
export async function judge(request, deps) {
  const record = deps.record ?? (() => {});
  const data = deps.rulesets[request.city];
  if (!data) return { status: 'error', error: `Unknown city "${request.city}".` };
  const rs = openRuleset(data);
  const answers = { ...(request.answers ?? {}) };

  let observation = request.observation;
  if (!observation) {
    observation = await deps.model.observe(observeMessages(rs, { text: request.text, imageDataUrl: request.imageDataUrl }));
    record({ kind: 'observation', observation });
  }
  const components = (observation.components ?? []).filter((c) => c && c.name).slice(0, LIMITS.maxComponents);
  if (components.length === 0) return { status: 'done', city: rs.id, observation, results: [], note: 'Nothing recognisable to sort.' };

  const results = [];
  for (const [index, component] of components.entries()) {
    const out = await judgeComponent({ rs, deps, component, index, request, answers, record });
    if (out.ask) return { status: 'ask', city: rs.id, observation, question: out.ask };
    results.push(out);
  }
  return { status: 'done', city: rs.id, observation, results };
}

async function judgeComponent({ rs, deps, component, index, request, answers, record }) {
  const queries = [...(component.names ?? []), component.name];
  const candidates = retrieve(rs, queries, LIMITS.candidates);
  record({ kind: 'candidates', component: component.name, ids: candidates.map((c) => c.rule.id) });
  const inspected = {};
  const attempts = [];
  let feedback = [];

  for (let round = 1; round <= LIMITS.rounds; round++) {
    const facts = { ...(component.features ?? {}), ...inspected, ...answersFor(answers, index) };
    const choice = await deps.model.choose(chooseMessages(rs, { component, facts, candidates, feedback }));
    attempts.push({ round, choice });
    record({ kind: 'choice', component: component.name, round, choice });

    if (choice.action === 'none') return abstain(rs, component, attempts, 'NO_RULE', 'No rule of this city covers the item.');

    if (choice.action !== 'verdict') { feedback = [{ code: 'BAD_ACTION', detail: 'Reply with action verdict or none.' }]; continue; }

    // An unresolved branch becomes one question: first a second look at the photo, then the person.
    const open = unresolved(rs, choice);
    if (open) {
      if (Object.keys(inspected).length + Object.keys(answersFor(answers, index)).length >= LIMITS.questions) {
        feedback = [{ code: 'NO_MORE_QUESTIONS', detail: 'No more questions are allowed. Choose the best supported rule and bin, or answer none.' }];
        continue;
      }
      const feature = open.feature;
      if (feature in facts && facts[feature] !== null && facts[feature] !== undefined) {
        feedback = [{ code: 'FACT_ALREADY_KNOWN', detail: `"${feature}" is already in KNOWN FACTS (${facts[feature]}). Use it.` }];
        continue;
      }
      if (feature in answersFor(answers, index)) {
        feedback = [{ code: 'PERSON_DOES_NOT_KNOW', detail: `The person cannot tell "${feature}". Do not ask it again. If the rule cannot be applied without it, answer none.` }];
        continue;
      }
      if (request.imageDataUrl) {
        const r = await deps.model.inspect(inspectMessages({ question: open.question, imageDataUrl: request.imageDataUrl, componentName: component.name }));
        record({ kind: 'inspect', component: component.name, feature, answer: r.answer });
        if (r.answer === 'yes' || r.answer === 'no') { inspected[feature] = r.answer === 'yes'; feedback = []; continue; }
      }
      return { ask: { id: `${index}:${feature}`, component: component.name, feature, text: open.question } };
    }

    const proposal = { ruleId: choice.rule_id, bin: choice.bin, quote: choice.quote, branches: (choice.branches ?? []).map(toBranch) };
    const outcome = verify(rs, proposal, { names: [...queries], features: { ...(component.features ?? {}), ...inspected }, answers: answersFor(answers, index) });
    attempts[attempts.length - 1].check = outcome.ok ? 'pass' : outcome.failures;
    record({ kind: 'check', component: component.name, round, ok: outcome.ok, failures: outcome.ok ? [] : outcome.failures });
    if (outcome.ok) return shown(rs, component, outcome, proposal, attempts, { ...facts });
    feedback = outcome.failures;
    // Last round and the only problem is a branch claimed without a fact: ask the person rather than give up.
    if (round === LIMITS.rounds && outcome.failures.every((f) => f.code === 'BRANCH_EVIDENCE_MISSING')) {
      const b = (choice.branches ?? []).find((x) => x.applies === true || x.applies === false);
      const used = Object.keys(inspected).length + Object.keys(answersFor(answers, index)).length;
      const feature = String(b?.fact ?? '').trim() || 'condition';
      if (b && used < LIMITS.questions && !(feature in answersFor(answers, index))) {
        return { ask: { id: `${index}:${feature}`, component: component.name, feature, text: `Does this apply to your item? "${b.quote}"` } };
      }
    }
  }
  return abstain(rs, component, attempts, 'CHECK_FAILED', 'No answer passed the check.', feedback);
}

function answersFor(answers, index) {
  const out = {};
  for (const [k, v] of Object.entries(answers)) {
    const [i, ...rest] = k.split(':');
    if (Number(i) === index && rest.length) out[rest.join(':')] = v;
  }
  return out;
}

function shown(rs, component, outcome, proposal, attempts, facts) {
  const { rule, branches } = outcome;
  const removals = branchesOf(rs, rule).filter((b) => b.removal).map((b) => b.sentence);
  const otherPart = [...new Set([...(proposal.branches ?? []).filter((b) => b.applies === 'other_part').map((b) => b.quote), ...removals])];
  return {
    status: 'verified',
    component: component.name,
    bin: rs.bins.get(proposal.bin),
    rule: { id: rule.id, item: rule.item, category: rule.category },
    quote: proposal.quote,
    steps: rule.instructions,        // official wording, copied by code, not written by the model
    gloss: rule.gloss ?? null,       // our English reading of a non-English rule (data/taipei_gloss.json); shown under the official wording
    otherParts: otherPart,
    collection: rule.collection ?? null,
    because: branches.length ? branches.map((b) => b.sentence) : [],
    // every condition of the rule that was settled, with the fact it was settled by (shown on the card)
    considered: (proposal.branches ?? []).filter((b) => b.applies === true || b.applies === false).map((b) => ({ sentence: b.quote, applies: b.applies, fact: b.evidence?.feature ?? null, value: b.evidence?.value ?? null })),
    facts,
    source: rs.data.source,
    attempts: attempts.length,
    checks: ['rule exists', 'quote is word for word', 'bin matches the rule and the facts'],
  };
}

function abstain(rs, component, attempts, code, why, lastFailures) {
  return {
    status: 'abstain',
    component: component.name,
    code,
    why,
    lastFailures: lastFailures ?? null,
    whenUnsure: rs.data.whenUnsure,
    attempts: attempts.length,
    source: rs.data.source,
  };
}

const asBool = (v) => (v === true || v === 'true' || v === 'yes' ? true : v === false || v === 'false' || v === 'no' ? false : v);

function toBranch(b) {
  return { quote: b.quote, applies: asBool(b.applies), evidence: b.fact !== undefined ? { feature: b.fact, value: asBool(b.value) } : b.evidence };
}

/** The first branch sentence the model could not settle, if it really is a branch sentence of the chosen rule. */
function unresolved(rs, choice) {
  const rule = rs.byId.get(choice.rule_id);
  if (!rule) return null;
  const real = new Set(branchesOf(rs, rule).filter((b) => !b.removal).map((b) => b.sentence));
  for (const b of choice.branches ?? []) {
    if (b.applies !== 'unknown' || !real.has(normalizeQuote(b.quote))) continue;
    const feature = String(b.fact ?? '').trim();
    const question = String(b.question ?? '').trim();
    if (feature && question) return { feature, question: question.slice(0, 200) };
  }
  return null;
}
