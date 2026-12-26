'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLimitView } = require('../src/limits-layout');

const c = (v) => Math.round(Number(v) * 100);

const base = {
  direction: 'higher',
  goalCents: c(95000),
  walkAwayCents: c(85000),
  theirLast: c(84000),
  yourLast: c(102000),
  currency: '$',
  hideLimits: false
};

test('better side is on the right for both higher and lower directions', () => {
  const higher = buildLimitView(base);
  assert.ok(higher.markers.goal.pos > higher.markers.walk.pos);
  assert.ok(higher.markers.yours.pos > higher.markers.theirs.pos);
  assert.ok(higher.markers.goal.label.includes('$95,000'));
  assert.ok(higher.markers.walk.label.includes('$85,000'));

  const lower = buildLimitView({
    ...base,
    direction: 'lower',
    goalCents: c(18000),
    walkAwayCents: c(20500),
    theirLast: c(17200),
    yourLast: c(17000)
  });
  // Lower is better, so the goal and the smaller offer sit further right.
  assert.ok(lower.markers.goal.pos > lower.markers.walk.pos);
  assert.ok(lower.markers.yours.pos > lower.markers.theirs.pos);
});

test('hiding limits removes limit markers and computes the scale from offers only', () => {
  const a = buildLimitView({ ...base, hideLimits: true });
  assert.equal(a.markers.goal.visible, false);
  assert.equal(a.markers.walk.visible, false);
  assert.equal(a.markers.goal.pos, null);
  assert.equal(a.markers.walk.pos, null);
  assert.equal(a.markers.goal.label, '');
  assert.equal(a.markers.walk.label, '');
  assert.ok(!a.srText.includes('95,000'));
  assert.ok(!a.srText.includes('85,000'));
  assert.ok(!a.srText.includes('Goal'));
  assert.ok(!a.srText.includes('Walk-away'));
  assert.ok(a.srText.includes('Their last offer: $84,000'));
  assert.ok(a.srText.includes('Your last offer: $102,000'));

  const b = buildLimitView({
    ...base,
    goalCents: c(500000),
    walkAwayCents: c(400000),
    hideLimits: true
  });
  assert.equal(a.markers.theirs.pos, b.markers.theirs.pos);
  assert.equal(a.markers.yours.pos, b.markers.yours.pos);
  assert.equal(a.srText, b.srText);
});

test('hidden limits with no offers do not reveal the limits', () => {
  const view = buildLimitView({
    direction: 'lower',
    goalCents: c(18000),
    walkAwayCents: c(20500),
    theirLast: null,
    yourLast: null,
    currency: '$',
    hideLimits: true
  });
  assert.equal(view.markers.goal.visible, false);
  assert.equal(view.markers.theirs.visible, false);
  assert.equal(view.srText, 'Limits hidden. No offers yet.');
});

test('visible text version names every value for screen readers', () => {
  const view = buildLimitView(base);
  assert.equal(
    view.srText,
    'Goal: $95,000; Walk-away: $85,000; Their last offer: $84,000; Your last offer: $102,000.'
  );
});

test('missing offers hide only their markers', () => {
  const view = buildLimitView({ ...base, theirLast: null, yourLast: null });
  assert.equal(view.markers.theirs.visible, false);
  assert.equal(view.markers.yours.visible, false);
  assert.equal(view.markers.goal.visible, true);
  assert.equal(view.markers.walk.visible, true);
});
