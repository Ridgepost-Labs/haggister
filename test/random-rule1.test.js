'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeResult,
  isBetter,
  isAsGoodOrBetter,
  isPastWalkAway
} = require('../src/math');
const { createDeal, addOffer } = require('../src/deal');
const { MAX_CENTS } = require('../src/number-input');

const DEAL_COUNT = 200000;
const SEED = 0x5eed1234;

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function pickGoal(rng) {
  const bucket = Math.floor(rng() * 5);
  if (bucket === 0) return randInt(rng, 100, 9999); // under 100
  if (bucket === 1) return randInt(rng, 10000, 199999); // under 2,000
  if (bucket === 2) return randInt(rng, 200000, 4999999); // under 50,000
  if (bucket === 3) return randInt(rng, 5000000, 49999999); // under 500,000
  return randInt(rng, 50000000, 9000000000); // 1,000 step
}

function makeSetup(rng, index) {
  const direction = index % 2 === 0 ? 'higher' : 'lower';
  const goalCents = pickGoal(rng);
  const diff = Math.max(1, Math.floor(goalCents * (0.03 + rng() * 0.35)));
  const walkAwayCents = direction === 'higher' ? goalCents - diff : goalCents + diff;
  const extra = Math.floor(goalCents * (rng() * 0.25));
  const openingCents = direction === 'higher' ? goalCents + extra : goalCents - extra;
  const safeWalk = Math.min(MAX_CENTS, Math.max(1, walkAwayCents));
  const safeOpening = Math.min(MAX_CENTS, Math.max(1, openingCents));
  return {
    direction,
    currency: '$',
    unit: '',
    goalCents,
    walkAwayCents: safeWalk,
    openingCents: safeOpening,
    trades: []
  };
}

function offerValue(rng, deal, side, lastBySide) {
  if (lastBySide[side] !== undefined && rng() < 0.18) return lastBySide[side];
  const roll = rng();
  let value;
  if (roll < 0.15) {
    const delta = Math.max(1, Math.floor(deal.walkAwayCents * 0.05));
    value = deal.walkAwayCents + randInt(rng, -delta, delta);
  } else if (roll < 0.30) {
    const delta = Math.max(1, Math.floor(deal.goalCents * 0.05));
    value = deal.goalCents + randInt(rng, -delta, delta);
  } else if (roll < 0.45) {
    value = randInt(rng, Math.min(deal.goalCents, deal.openingCents), Math.max(deal.goalCents, deal.openingCents));
  } else {
    const base = Math.min(deal.goalCents, deal.walkAwayCents, deal.openingCents);
    const top = Math.max(deal.goalCents, deal.walkAwayCents, deal.openingCents);
    const low = Math.max(1, Math.floor(base * 0.6));
    const high = Math.min(MAX_CENTS, Math.ceil(top * 1.4));
    value = randInt(rng, low, high);
  }
  return Math.min(MAX_CENTS, Math.max(1, value));
}

function checkRule1(deal, result) {
  const dir = deal.direction;
  const M = result.yourLast;
  const T = result.theirLast;

  // Clarified Rule 1: no suggested number past walk-away, none better for the
  // person than their own last offer, and each strictly better than their
  // current offer. (A counter may give ground from the person's last offer.)
  if (result.number !== null) {
    if (isPastWalkAway(deal, result.number)) throw new Error('number past walk-away');
    if (M !== null && isBetter(dir, result.number, M)) throw new Error('number better than own last offer');
    if (T !== null && !isBetter(dir, result.number, T)) throw new Error('number not better than their current offer');
  }

  if (result.kind === 'take-theirs') {
    if (M === null || T === null || !isBetter(dir, M, T)) throw new Error('take-theirs without a better hold number');
  }
  if (result.kind === 'goal-met') {
    if (T === null || !isAsGoodOrBetter(dir, T, deal.goalCents)) throw new Error('goal-met without goal');
    if (result.number !== null) throw new Error('goal-met with a counter');
  }
  if (result.kind === 'past-walkaway') {
    if (M === null || !isPastWalkAway(deal, M)) throw new Error('past-walkaway mismatch');
    if (result.number !== null) throw new Error('past-walkaway with a counter');
  }
  if (result.kind === 'wait') {
    if (deal.offers[deal.offers.length - 1].side !== 'me') throw new Error('wait without own last entry');
    if (result.number !== null) throw new Error('wait with a counter');
  }
  if (result.kind === 'their-better') {
    if (M === null || T === null || !isAsGoodOrBetter(dir, T, M)) throw new Error('their-better mismatch');
    if (result.number !== null) throw new Error('their-better with a counter');
  }
  if (result.kind === 'counter' || result.kind === 'hold') {
    if (result.number !== result.counter) throw new Error('counter mismatch');
  }
  if ((result.kind === 'counter' || result.kind === 'hold') && result.yourLast === null) {
    throw new Error('counter without own last offer');
  }
}

test('200,000 made-up deals in both directions never break Rule 1', () => {
  const rng = makeRng(SEED);
  const kinds = {
    start: 0,
    'goal-met': 0,
    'past-walkaway': 0,
    wait: 0,
    'their-better': 0,
    counter: 0,
    hold: 0,
    'take-theirs': 0
  };
  const directionCounts = { higher: 0, lower: 0 };
  let suggestionsChecked = 0;

  for (let i = 0; i < DEAL_COUNT; i += 1) {
    const setup = makeSetup(rng, i);
    const created = createDeal(setup, { id: `random-${i}`, now: i });
    assert.equal(created.ok, true, `invalid generated setup at deal ${i}`);
    let deal = created.deal;
    directionCounts[deal.direction] += 1;

    const offerCount = randInt(rng, 3, 8);
    const lastBySide = {};
    for (let j = 0; j < offerCount; j += 1) {
      const side = rng() < 0.5 ? 'they' : 'me';
      const cents = offerValue(rng, deal, side, lastBySide);
      lastBySide[side] = cents;
      deal = addOffer(deal, { side, cents, at: i * 100 + j, note: '' });
      const result = computeResult(deal);
      if (!Object.prototype.hasOwnProperty.call(kinds, result.kind)) {
        throw new Error(`unknown result kind: ${result.kind}`);
      }
      kinds[result.kind] += 1;
      if (result.number !== null) suggestionsChecked += 1;
      checkRule1(deal, result);
    }
  }

  assert.equal(DEAL_COUNT, 200000);
  assert.deepEqual(directionCounts, { higher: 100000, lower: 100000 });
  assert.ok(suggestionsChecked > 0);
  for (const [kind, count] of Object.entries(kinds)) {
    assert.ok(count > 0, `no random deal produced kind ${kind}`);
  }
});
