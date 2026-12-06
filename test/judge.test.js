import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulesets } from './helpers.js';
import { judge } from '../core/judge.js';

// A scripted model: each method pops the next prepared answer.
function scripted({ observe = [], choose = [], inspect = [] }) {
  const q = { observe: [...observe], choose: [...choose], inspect: [...inspect] };
  const seen = { choose: [] };
  const pop = (k) => { if (!q[k].length) throw new Error(`no scripted ${k} left`); return q[k].shift(); };
  return {
    seen,
    observe: async () => pop('observe'),
    choose: async (m) => { seen.choose.push(m); return pop('choose'); },
    inspect: async () => pop('inspect'),
  };
}
const lidQuote = 'Place any black or compostable plastic in the Garbage Bin.';

test('verified answer carries the official steps, copied by code', async () => {
  const model = scripted({
    observe: [{ components: [{ name: 'paper cup', names: ['hot drink paper cup'], features: {} }] }],
    choose: [{ action: 'verdict', rule_id: 'A0800', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: [] }],
  });
  const r = await judge({ city: 'toronto', text: 'coffee cup' }, { rulesets, model });
  assert.equal(r.status, 'done');
  assert.equal(r.results[0].status, 'verified');
  assert.deepEqual(r.results[0].steps, ['Place this item in the Garbage Bin.']);
  assert.equal(r.results[0].bin.id, 'garbage');
});

test('a wrong answer is sent back with the reason, then fixed', async () => {
  const model = scripted({
    observe: [{ components: [{ name: 'paper cup', names: ['hot drink paper cup'], features: {} }] }],
    choose: [
      { action: 'verdict', rule_id: 'A0800', bin: 'blue', quote: 'Place this item in the Garbage Bin.', branches: [] },
      { action: 'verdict', rule_id: 'A0800', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: [] },
    ],
  });
  const r = await judge({ city: 'toronto', text: 'cup' }, { rulesets, model });
  assert.equal(r.results[0].status, 'verified');
  assert.equal(r.results[0].attempts, 2);
  assert.match(JSON.stringify(model.seen.choose[1]), /BIN_DISAGREES_WITH_RULE/);
});

test('failed rounds end in no answer, never in a guess', async () => {
  const bad = { action: 'verdict', rule_id: 'A0800', bin: 'garbage', quote: 'Cups are fine in the blue bin.', branches: [] };
  const model = scripted({
    observe: [{ components: [{ name: 'paper cup', names: ['hot drink paper cup'], features: {} }] }],
    choose: [bad, bad, bad, bad],
  });
  const r = await judge({ city: 'toronto', text: 'cup' }, { rulesets, model });
  assert.equal(r.results[0].status, 'abstain');
  assert.equal(r.results[0].code, 'CHECK_FAILED');
  assert.match(r.results[0].whenUnsure.url, /toronto\.ca/);
});

test('missing fact becomes one question; the answer makes the verdict pass', async () => {
  const comp = { name: 'plastic lid', names: ['plastic coffee cup lid'], features: {} };
  const need = { action: 'verdict', rule_id: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.', branches: [{ quote: lidQuote, applies: 'unknown', fact: 'black', question: 'Is the lid black?' }] };
  const verdict = { action: 'verdict', rule_id: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.', branches: [{ quote: lidQuote, applies: false, fact: 'black', value: false }] };
  const deps1 = { rulesets, model: scripted({ observe: [{ components: [comp] }], choose: [need] }) };
  const first = await judge({ city: 'toronto', text: 'plastic lid from my coffee' }, deps1);
  assert.equal(first.status, 'ask');
  assert.equal(first.question.text, 'Is the lid black?');
  const deps2 = { rulesets, model: scripted({ choose: [verdict] }) };
  const second = await judge({ city: 'toronto', text: 'plastic lid from my coffee', observation: first.observation, answers: { [first.question.id]: false } }, deps2);
  assert.equal(second.status, 'done');
  assert.equal(second.results[0].bin.id, 'blue');
});

test('with a photo the question goes to a second look at the photo first', async () => {
  const comp = { name: 'plastic lid', names: ['plastic coffee cup lid'], features: {} };
  const model = scripted({
    observe: [{ components: [comp] }],
    choose: [
      { action: 'verdict', rule_id: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.', branches: [{ quote: lidQuote, applies: 'unknown', fact: 'black', question: 'Is the lid black?' }] },
      { action: 'verdict', rule_id: 'A0683', bin: 'garbage', quote: 'Place this item in the Garbage Bin.', branches: [] },
    ],
    inspect: [{ answer: 'yes' }],
  });
  const r = await judge({ city: 'toronto', imageDataUrl: 'data:image/jpeg;base64,AAAA' }, { rulesets, model });
  assert.equal(r.status, 'done');
  assert.equal(r.results[0].bin.id, 'garbage');
});

test('a made-up answer for a branch is never accepted: the person is asked, and "not sure" ends in no answer', async () => {
  const comp = { name: 'plastic lid', names: ['plastic coffee cup lid'], features: {} };
  const guess = { action: 'verdict', rule_id: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.', branches: [{ quote: lidQuote, applies: false, fact: 'black', value: false }] };
  const first = await judge({ city: 'toronto', text: 'lid' }, { rulesets, model: scripted({ observe: [{ components: [comp] }], choose: [guess, guess, guess, guess] }) });
  assert.equal(first.status, 'ask');
  const second = await judge({ city: 'toronto', text: 'lid', observation: first.observation, answers: { [first.question.id]: null } }, { rulesets, model: scripted({ choose: [guess, guess, guess, guess] }) });
  assert.equal(second.results[0].status, 'abstain');
});

test('taipei verdict returns collection days', async () => {
  const model = scripted({
    observe: [{ components: [{ name: '行動電源', names: ['行動電源'], features: {} }] }],
    choose: [{ action: 'verdict', rule_id: 'TPE09', bin: 'hazard', quote: '乾電池、行動電源', branches: [] }],
  });
  const r = await judge({ city: 'taipei', text: 'power bank' }, { rulesets, model });
  assert.deepEqual(r.results[0].collection.days, [1, 2, 4, 5, 6]);
});

test('unknown city is an error', async () => {
  const r = await judge({ city: 'paris', text: 'cup' }, { rulesets, model: scripted({}) });
  assert.equal(r.status, 'error');
});

test('string booleans from the model are read as booleans', async () => {
  const comp = { name: 'plastic lid', names: ['plastic coffee cup lid'], features: { black: false } };
  const v = { action: 'verdict', rule_id: 'A0049', bin: 'blue', quote: 'Place this clean item in the Blue Bin.', branches: [{ quote: lidQuote, applies: 'false', fact: 'black', value: 'false' }] };
  const r = await judge({ city: 'toronto', text: 'lid' }, { rulesets, model: scripted({ observe: [{ components: [comp] }], choose: [v] }) });
  assert.equal(r.results[0].status, 'verified');
});
