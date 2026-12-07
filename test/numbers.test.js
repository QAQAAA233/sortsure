import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phrases, fill } from '../scripts/numbers.mjs';

const summary = { generatedFor: 'test-x', questions: 100, questionsInSet: 300, stopReason: 'the daily AI allowance was used', sortsure: { correct: 60, wrongShown: 2, noAnswer: 38, stillAsking: 10, referredToCity: 26, serviceError: 2 }, alone: { correct: 55, wrong: 44, invalid: 1 }, hazardous: { questions: 20, sortsureSentToCurbside: 0, aloneSentToCurbside: 5 } };

test('numbers in the sentences come from the summary', () => {
  const p = phrases(summary);
  assert.match(p.paragraph, /100 items/);
  assert.match(p.paragraph, /right bin for 60 of the 62 items where it showed a bin, and a wrong bin for 2/);
  assert.match(p.paragraph, /wrong bin for 45 of the same 100 items/);
  assert.match(p.paragraph, /showed a bin for 62 of the 100 items \(62%\)/);
  assert.match(p.paragraph, /was right for 55/);
  assert.match(p.paragraph, /10 ended with a yes\/no question still open.*26 ended by pointing to the City's own page and 2 failed because of a service error/);
  assert.match(p.hazard, /sent 0 to a curbside bin .* and the model on its own sent 5/);
  assert.equal(p.partial, true);
  assert.match(p.coverage, /100 of the 300/);
  assert.match(p.spoken, /random sample of 100 of the 300/);
});

test('a run with no wrong bin leads with that, and an old summary without the split still reads correctly', () => {
  const clean = phrases({ ...summary, sortsure: { correct: 60, wrongShown: 0, noAnswer: 40 } });
  assert.match(clean.paragraph, /^Every bin SortSure showed was the right one: 60 of 60\./);
  assert.match(clean.paragraph, /For the other 40, it gave no answer and pointed to the City's own page/);
  assert.match(clean.spoken, /Every bin SortSure showed was right: 60 of 60/);
  const none = phrases({ ...summary, sortsure: { correct: 0, wrongShown: 0, noAnswer: 100 } });
  assert.match(none.lead, /did not show a bin for any/);
});

test('when every unanswered item ended the same way, the sentence says all of them', () => {
  const one = phrases({ ...summary, sortsure: { correct: 60, wrongShown: 2, noAnswer: 38, stillAsking: 0, referredToCity: 38, serviceError: 0 } });
  assert.match(one.paragraph, /For the other 38, all 38 ended by pointing to the City's own page\./);
});

test('a finished run says so, and a worse result is not described as better', () => {
  const done = phrases({ ...summary, questions: 300 });
  assert.match(done.coverage, /All 300 test items were run/);
  const worse = phrases({ ...summary, sortsure: { correct: 20, wrongShown: 50, noAnswer: 30 } });
  assert.match(worse.compare, /did not show fewer wrong bins/);
});

test('an empty or unknown field is an error, never an empty string', () => {
  assert.throws(() => fill('x {{nope}}', {}), /Unknown field/);
  assert.throws(() => fill('x {{video}}', { video: '' }), /no value yet/);
  assert.equal(fill('a {{b}}', { b: 3 }), 'a 3');
});
