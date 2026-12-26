'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { formatWhen } = require('../src/time-format');

test('today shows only the time', () => {
  const now = new Date(2026, 11, 25, 14, 0, 0).getTime();
  const at = new Date(2026, 11, 25, 9, 5, 0).getTime();
  const expected = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  assert.equal(formatWhen(at, now), expected);
});

test('another day includes the date and time', () => {
  const now = new Date(2026, 11, 25, 14, 0, 0).getTime();
  const at = new Date(2024, 0, 3, 9, 5, 0).getTime();
  const time = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const result = formatWhen(at, now);
  assert.notEqual(result, time);
  assert.ok(result.includes(time));
  assert.ok(result.includes('2024'));
  assert.match(result, /2024.*,.*\d/);
});

test('invalid timestamps give an empty string', () => {
  assert.equal(formatWhen(null, Date.now()), '');
  assert.equal(formatWhen('not a date', Date.now()), '');
});
