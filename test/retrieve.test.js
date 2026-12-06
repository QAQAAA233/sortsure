import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toronto, taipei } from './helpers.js';
import { openRuleset } from '../core/ruleset.js';
import { retrieve } from '../core/retrieve.js';

const T = openRuleset(toronto);
const P = openRuleset(taipei);
const ids = (r) => r.map((x) => x.rule.id);

test('paper coffee cup finds the hot drink cup rules', () => {
  const r = retrieve(T, ['paper coffee cup', 'disposable coffee cup'], 20);
  assert.ok(ids(r).includes('A0870'));
  assert.ok(ids(r).includes('A0711'));
});

test('lid finds both lid rules', () => {
  const r = retrieve(T, ['plastic coffee cup lid'], 10);
  assert.ok(ids(r).includes('A0049') && ids(r).includes('A0683'));
});

test('lithium battery finds the HHW rule', () => {
  assert.ok(ids(retrieve(T, ['lithium ion battery'], 10)).includes('A1634'));
});

test('taipei returns every rule, best first', () => {
  const r = retrieve(P, ['行動電源'], 20);
  assert.equal(r.length, 11);
  assert.equal(r[0].rule.id, 'TPE09');
  assert.equal(retrieve(P, ['保麗龍餐具'], 20)[0].rule.id, 'TPE02');
});
