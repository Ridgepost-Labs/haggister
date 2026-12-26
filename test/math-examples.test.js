'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeResult,
  roundingStepCents,
  isPastWalkAway,
  isBetter
} = require('../src/math');

function c(value) {
  const parts = String(value).split('.');
  const whole = Number(parts[0]);
  const frac = ((parts[1] || '') + '00').slice(0, 2);
  return whole * 100 + Number(frac);
}

let offerId = 0;
function makeDeal(direction, goal, walkAway, opening) {
  return {
    direction,
    currency: '$',
    unit: '',
    goalCents: c(goal),
    walkAwayCents: c(walkAway),
    openingCents: opening === null || opening === undefined ? null : c(opening),
    offers: []
  };
}

function add(deal, side, value) {
  offerId += 1;
  deal.offers.push({ id: `o${offerId}`, side, cents: c(value), at: 0, note: '' });
}

function expectStep(deal, kind, number, message) {
  const result = computeResult(deal);
  assert.equal(result.kind, kind);
  assert.equal(result.number, number === null ? null : c(number));
  if (message) assert.equal(result.message, message);
  return result;
}

test('higher example: opening 102,000, goal 95,000, walk-away 85,000', () => {
  const deal = makeDeal('higher', 95000, 85000, 102000);
  expectStep(deal, 'start', 102000, 'Start with your opening offer.');

  add(deal, 'they', 80000);
  expectStep(deal, 'start', 102000);

  add(deal, 'me', 102000);
  expectStep(deal, 'wait', null, 'Wait for their answer.');

  add(deal, 'they', 84000);
  expectStep(deal, 'counter', 98500, 'Suggested counteroffer.');

  add(deal, 'me', 98500);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 87000);
  expectStep(deal, 'counter', 97000);

  add(deal, 'me', 97000);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 87000);
  expectStep(deal, 'hold', 97000, 'Hold at $97,000.');

  add(deal, 'they', 95000);
  expectStep(deal, 'goal-met', null, 'Their offer meets your goal.');
});

test('lower example: opening 17,000, goal 18,000, walk-away 20,500', () => {
  const deal = makeDeal('lower', 18000, 20500, 17000);
  expectStep(deal, 'start', 17000, 'Start with your opening offer.');

  add(deal, 'me', 17000);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 22000);
  expectStep(deal, 'counter', 17200);

  add(deal, 'me', 17200);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 21200);
  expectStep(deal, 'counter', 17600);

  add(deal, 'me', 17600);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 20900);
  expectStep(deal, 'counter', 17800);

  add(deal, 'me', 17700);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 21000);
  expectStep(deal, 'hold', 17700, 'Hold at $17,700.');

  add(deal, 'they', 20300);
  expectStep(deal, 'counter', 17800);
});

test('lower example: one rounding step when rounding returns to the last offer', () => {
  const deal = makeDeal('lower', 18000, 20500, 17000);
  expectStep(deal, 'start', 17000);
  add(deal, 'me', 17000);
  add(deal, 'they', 22000);
  expectStep(deal, 'counter', 17200);
  add(deal, 'me', 17900);
  add(deal, 'they', 21500);
  expectStep(deal, 'counter', 18000);
  add(deal, 'me', 18000);
  add(deal, 'they', 21000);
  expectStep(deal, 'counter', 18500);
});

test('higher example: no opening, goal 40, walk-away 32', () => {
  const deal = makeDeal('higher', 40, 32, null);
  expectStep(deal, 'start', 40, 'Start with this number.');

  add(deal, 'they', 30);
  expectStep(deal, 'start', 40);

  add(deal, 'me', 40);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 31);
  expectStep(deal, 'counter', 39);

  add(deal, 'me', 39);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 33);
  expectStep(deal, 'counter', 37);

  add(deal, 'me', 38);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 37.5);
  expectStep(deal, 'take-theirs', null, 'Take theirs, or hold at $38.');
});

test('higher example: opening 500, goal 450, walk-away 400', () => {
  const deal = makeDeal('higher', 450, 400, 500);
  expectStep(deal, 'start', 500);

  add(deal, 'they', 300);
  expectStep(deal, 'start', 500);

  add(deal, 'me', 400);
  expectStep(deal, 'wait', null);

  add(deal, 'they', 350);
  expectStep(deal, 'hold', 400, 'Hold at $400.');

  add(deal, 'me', 390);
  expectStep(deal, 'past-walkaway', null, 'You are past your walk-away number.');
});

test('their offer as good as yours or better stops the counter', () => {
  const deal = makeDeal('higher', 100, 80, 120);
  add(deal, 'they', 90);
  add(deal, 'me', 90);
  add(deal, 'they', 95);
  expectStep(deal, 'their-better', null, 'Their offer is as good as yours or better.');
});

test('their offer meeting the goal is checked before the walk-away warning', () => {
  const deal = makeDeal('higher', 100, 80, 120);
  add(deal, 'they', 105);
  add(deal, 'me', 70);
  expectStep(deal, 'goal-met', null, 'Their offer meets your goal.');
});

test('rounding step follows the size of the goal', () => {
  assert.equal(roundingStepCents(c(99.99)), 25);
  assert.equal(roundingStepCents(c(100)), 1000);
  assert.equal(roundingStepCents(c(1999.99)), 1000);
  assert.equal(roundingStepCents(c(2000)), 10000);
  assert.equal(roundingStepCents(c(49999.99)), 10000);
  assert.equal(roundingStepCents(c(50000)), 50000);
  assert.equal(roundingStepCents(c(499999.99)), 50000);
  assert.equal(roundingStepCents(c(500000)), 100000);
});

test('walk-away checks are direction aware', () => {
  const higher = makeDeal('higher', 100, 80, 120);
  assert.equal(isPastWalkAway(higher, c(79)), true);
  assert.equal(isPastWalkAway(higher, c(80)), false);
  assert.equal(isPastWalkAway(higher, c(81)), false);
  const lower = makeDeal('lower', 100, 120, 90);
  assert.equal(isPastWalkAway(lower, c(121)), true);
  assert.equal(isPastWalkAway(lower, c(120)), false);
  assert.equal(isPastWalkAway(lower, c(119)), false);
  assert.equal(isBetter('higher', c(5), c(4)), true);
  assert.equal(isBetter('lower', c(4), c(5)), true);
});
