import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyCap, NORMAL_CAP, JUDGING_CAP, JUDGING_WINDOWS } from '../src/cap.js';

test('normal days keep the cap under the 10,000 neurons a day that Workers AI includes', () => {
  assert.equal(dailyCap(new Date('2026-12-07T05:00:00Z')), NORMAL_CAP);
  assert.equal(dailyCap(new Date('2026-12-15T00:00:00Z')), NORMAL_CAP);
  assert.equal(dailyCap(new Date('2026-12-20T23:59:59Z')), NORMAL_CAP);
  assert.equal(dailyCap(new Date('2027-01-01T00:00:00Z')), NORMAL_CAP);
  assert.ok(NORMAL_CAP < 10000);
});

test('each judging period uses the higher cap', () => {
  for (const d of ['2026-12-08T00:00:00Z', '2026-12-14T23:59:59Z', '2026-12-21T00:00:00Z', '2026-12-26T12:00:00Z', '2026-12-31T23:59:59Z']) assert.equal(dailyCap(new Date(d)), JUDGING_CAP, d);
});

test('the extra spend over all judging days stays near US$4', () => {
  const days = JUDGING_WINDOWS.reduce((n, [a, b]) => n + (Date.parse(b) - Date.parse(a)) / 86400000 + 1, 0);
  assert.equal(days, 18);
  assert.ok(days * ((JUDGING_CAP - 10000) / 1000) * 0.011 < 4.2);
});
