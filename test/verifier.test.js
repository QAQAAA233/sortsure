import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toronto, taipei } from './helpers.js';
import { openRuleset, branchesOf } from '../core/ruleset.js';
import { verify } from '../core/verifier.js';

const T = openRuleset(toronto);
const P = openRuleset(taipei);
const codes = (r) => r.failures.map((f) => f.code);

test('rule sets: every rule has an official text and a known bin', () => {
  for (const rs of [T, P]) {
    for (const r of rs.data.rules) {
      assert.ok(r.official.length > 0, r.id);
      assert.ok(rs.bins.has(r.bin), `${r.id} -> ${r.bin}`);
    }
  }
  assert.equal(T.data.rules.length, 2206);
  assert.equal(P.data.rules.length, 11);
});

test('hot drink paper cup: garbage, quote verbatim', () => {
  const r = verify(T, { ruleId: 'A0800', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: [] }, { names: ['paper coffee cup'] });
  assert.equal(r.ok, true);
});

test('invented rule id is rejected', () => {
  const r = verify(T, { ruleId: 'A9999', bin: 'garbage', quote: 'x' }, { names: ['cup'] });
  assert.deepEqual(codes(r), ['RULE_NOT_FOUND']);
});

test('quote that is not in the rule is rejected', () => {
  const r = verify(T, { ruleId: 'A0800', bin: 'garbage', quote: 'Paper cups are always recyclable.', branches: [] }, { names: ['paper cup'] });
  assert.ok(codes(r).includes('QUOTE_NOT_VERBATIM'));
});

test('quote comparison ignores curly quotes and spacing only', () => {
  const rule = T.data.rules.find((x) => /’/.test(x.official));
  assert.ok(rule, 'a rule with a curly apostrophe exists');
  const q = rule.official.replace(/’/g, "'").slice(0, 40);
  const r = verify(T, { ruleId: rule.id, bin: rule.bin, quote: q, branches: [] }, { names: [] });
  assert.ok(r.ok || !codes(r).includes('QUOTE_NOT_VERBATIM'));
});

test('rule about something else is rejected', () => {
  const r = verify(T, { ruleId: 'A0800', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: [] }, { names: ['lithium battery'] });
  assert.ok(codes(r).includes('RULE_UNRELATED'));
});

test('unknown bin is rejected', () => {
  const r = verify(T, { ruleId: 'A0800', bin: 'purple', quote: 'Place this item in the Garbage Bin.', branches: [] }, { names: ['paper cup'] });
  assert.ok(codes(r).includes('BIN_UNKNOWN'));
});

const lidQuote = 'Place any black or compostable plastic in the Garbage Bin.';
test('plastic lid: branch must be resolved with a known fact', () => {
  assert.equal(branchesOf(T, T.byId.get('A0049')).length, 1);
  const base = { ruleId: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.' };
  const facts = { names: ['plastic coffee cup lid'], features: {}, answers: { black: false } };
  assert.ok(codes(verify(T, { ...base, branches: [] }, facts)).includes('BRANCH_UNRESOLVED'));
  const ok = verify(T, { ...base, branches: [{ quote: lidQuote, applies: false, evidence: { feature: 'black', value: false } }] }, facts);
  assert.equal(ok.ok, true);
});

test('plastic lid: evidence the code cannot find is rejected', () => {
  const base = { ruleId: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.' };
  const b = [{ quote: lidQuote, applies: false, evidence: { feature: 'black', value: false } }];
  const r = verify(T, { ...base, branches: b }, { names: ['plastic coffee cup lid'], features: {}, answers: {} });
  assert.ok(codes(r).includes('BRANCH_EVIDENCE_MISSING'));
  const r2 = verify(T, { ...base, branches: b }, { names: ['plastic coffee cup lid'], features: { black: true }, answers: {} });
  assert.ok(codes(r2).includes('BRANCH_EVIDENCE_MISMATCH'));
});

test('plastic lid: a black lid cannot be sent to the blue bin', () => {
  const facts = { names: ['plastic coffee cup lid'], features: { black: true }, answers: {} };
  const b = [{ quote: lidQuote, applies: true, evidence: { feature: 'black', value: true } }];
  const bad = verify(T, { ruleId: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.', branches: b }, facts);
  assert.ok(codes(bad).includes('BIN_DISAGREES_WITH_RULE'));
  const good = verify(T, { ruleId: 'A0049', bin: 'garbage', quote: lidQuote, branches: b }, facts);
  assert.equal(good.ok, true);
});

test('evidence must be about what the sentence says', () => {
  const facts = { names: ['plastic coffee cup lid'], features: { photo_is_sharp: false }, answers: {} };
  const b = [{ quote: lidQuote, applies: false, evidence: { feature: 'photo_is_sharp', value: false } }];
  const r = verify(T, { ruleId: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.', branches: b }, facts);
  assert.ok(codes(r).includes('BRANCH_EVIDENCE_UNRELATED'));
});

test('other_part branches do not move this item', () => {
  const rule = T.byId.get('A0711');
  assert.ok(branchesOf(T, rule).length >= 1);
  const b = branchesOf(T, rule).map((x) => ({ quote: x.sentence, applies: 'other_part' }));
  const r = verify(T, { ruleId: 'A0711', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: b }, { names: ['disposable coffee cup'] });
  assert.equal(r.ok, true);
});

test('taipei: power bank sits with batteries, collection days come from the rule', () => {
  const r = verify(P, { ruleId: 'TPE09', bin: 'hazard', quote: '乾電池、行動電源', branches: [] }, { names: ['行動電源'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.rule.collection.days, [1, 2, 4, 5, 6]);
  const foam = verify(P, { ruleId: 'TPE02', bin: 'foam', quote: '保麗龍餐具類', branches: [] }, { names: ['保麗龍餐具'] });
  assert.equal(foam.ok, true);
  assert.deepEqual(foam.rule.collection.days, [2, 4, 6]);
});

test('taipei: wrong quote or unrelated rule fails', () => {
  assert.ok(codes(verify(P, { ruleId: 'TPE09', bin: 'hazard', quote: '手機電池可丟一般垃圾', branches: [] }, { names: ['行動電源'] })).includes('QUOTE_NOT_VERBATIM'));
  assert.ok(codes(verify(P, { ruleId: 'TPE10', bin: 'food', quote: '果皮', branches: [] }, { names: ['行動電源'] })).includes('RULE_UNRELATED'));
});

test('prohibitions and travel directions are not branches', () => {
  assert.equal(branchesOf(T, T.byId.get('A1634')).length, 0);
  for (const r of T.data.rules) {
    for (const b of branchesOf(T, r)) assert.ok(!/^(take|bring|call|visit)\b/i.test(b.sentence) && !/must not|do not|does not/i.test(b.sentence), `${r.id}: ${b.sentence}`);
  }
});

test('removal sentences need no fact and are shown as notes', () => {
  const rule = T.byId.get('A0138'); // pizza boxes (unsoiled): "Remove any plastic pieces and place those in the Garbage Bin."
  const br = branchesOf(T, rule);
  assert.ok(br.length >= 1 && br.every((b) => b.removal));
  const r = verify(T, { ruleId: 'A0138', bin: 'blue', quote: 'Place empty, unsoiled box in the Blue Bin.', branches: [] }, { names: ['pizza box'] });
  assert.equal(r.ok, true);
});
