'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { previewWarnings, awayFromLastNote, WARNING_TEXT } = require('../src/warnings');
const { createDeal, addOffer } = require('../src/deal');
const { computeResult } = require('../src/math');

const c = (v) => Math.round(Number(v) * 100);

function base(overrides = {}) {
  return createDeal({
    direction: 'higher',
    currency: '$',
    unit: '',
    goalCents: c(1000),
    walkAwayCents: c(800),
    openingCents: c(1200),
    trades: [],
    ...overrides
  }, { id: 'warn-deal', now: 1 }).deal;
}

test('past walk-away wording differs for own and their offers', () => {
  const higher = base();
  assert.deepEqual(previewWarnings(higher, 'they', c(700)), [WARNING_TEXT.theirPastWalkAway]);
  assert.equal(WARNING_TEXT.theirPastWalkAway, 'Their offer is still past your walk-away number.');
  assert.deepEqual(previewWarnings(higher, 'me', c(700)), [WARNING_TEXT.pastWalkAway]);

  const lower = base({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  assert.ok(previewWarnings(lower, 'they', c(21000)).includes(WARNING_TEXT.theirPastWalkAway));
  assert.ok(!previewWarnings(lower, 'they', c(21000)).includes(WARNING_TEXT.pastWalkAway));
  assert.ok(previewWarnings(lower, 'me', c(21000)).includes(WARNING_TEXT.pastWalkAway));
});

test('their offer meeting the goal says so instead of the inside-limit message', () => {
  let deal = base();
  deal = addOffer(deal, { side: 'they', cents: c(1000), at: 2 });
  assert.deepEqual(previewWarnings(deal, 'they', c(1000)), [WARNING_TEXT.meetsGoal]);
  assert.equal(WARNING_TEXT.meetsGoal, 'Their offer meets your goal.');
  assert.deepEqual(previewWarnings(deal, 'they', c(1050)), [WARNING_TEXT.meetsGoal]);

  const inside = previewWarnings(deal, 'they', c(950));
  assert.ok(inside.includes(WARNING_TEXT.insideLimit));
  assert.ok(!inside.includes(WARNING_TEXT.meetsGoal));

  const lower = base({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  assert.deepEqual(previewWarnings(lower, 'they', c(18000)), [WARNING_TEXT.meetsGoal]);
  assert.deepEqual(previewWarnings(lower, 'they', c(17500)), [WARNING_TEXT.meetsGoal]);
});

test('you moved twice only when the new own offer gives ground from your last one', () => {
  const deal = base();
  const one = addOffer(deal, { side: 'me', cents: c(1100), at: 2 });
  assert.ok(previewWarnings(one, 'me', c(1050)).includes(WARNING_TEXT.movedTwice));
  assert.ok(!previewWarnings(one, 'me', c(1150)).includes(WARNING_TEXT.movedTwice));
  assert.ok(!previewWarnings(one, 'me', c(1100)).includes(WARNING_TEXT.movedTwice));
  assert.ok(!previewWarnings(deal, 'me', c(1050)).includes(WARNING_TEXT.movedTwice));

  let answered = addOffer(one, { side: 'they', cents: c(1050), at: 3 });
  answered = addOffer(answered, { side: 'they', cents: c(1050), at: 4 });
  assert.ok(!previewWarnings(answered, 'me', c(900)).includes(WARNING_TEXT.movedTwice));

  let lower = base({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  lower = addOffer(lower, { side: 'me', cents: c(17000), at: 2 });
  assert.ok(previewWarnings(lower, 'me', c(17500)).includes(WARNING_TEXT.movedTwice));
  assert.ok(!previewWarnings(lower, 'me', c(16800)).includes(WARNING_TEXT.movedTwice));
});

test('you moved more only with two their offers and more ground than the suggestion', () => {
  let deal = base({ goalCents: c(95000), walkAwayCents: c(85000), openingCents: c(102000) });
  deal = addOffer(deal, { side: 'they', cents: c(80000), at: 2 });
  deal = addOffer(deal, { side: 'me', cents: c(102000), at: 3 });
  deal = addOffer(deal, { side: 'they', cents: c(84000), at: 4 });
  const suggestion = computeResult(deal);
  assert.equal(suggestion.kind, 'counter');
  assert.equal(suggestion.number, c(98500));

  assert.ok(previewWarnings(deal, 'me', c(98000)).includes(WARNING_TEXT.movedMore));
  assert.ok(!previewWarnings(deal, 'me', c(98500)).includes(WARNING_TEXT.movedMore));
  assert.ok(!previewWarnings(deal, 'me', c(99000)).includes(WARNING_TEXT.movedMore));
  assert.ok(!previewWarnings(deal, 'me', c(103000)).includes(WARNING_TEXT.movedMore));

  // One offer from the other side: the warning must stay off even when the
  // typed counter is more ground than the suggestion.
  let lower = base({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  lower = addOffer(lower, { side: 'me', cents: c(17000), at: 2 });
  lower = addOffer(lower, { side: 'they', cents: c(22000), at: 3 });
  const firstCounter = computeResult(lower);
  assert.equal(firstCounter.kind, 'counter');
  assert.equal(firstCounter.number, c(17200));
  assert.ok(!previewWarnings(lower, 'me', c(17200)).includes(WARNING_TEXT.movedMore));
  assert.ok(!previewWarnings(lower, 'me', c(17300)).includes(WARNING_TEXT.movedMore));
});

test('own offer worse than their current offer gets the better-for-you warning', () => {
  let higher = base();
  higher = addOffer(higher, { side: 'they', cents: c(900), at: 2 });
  assert.ok(previewWarnings(higher, 'me', c(850)).includes(WARNING_TEXT.betterThanYours));
  assert.equal(WARNING_TEXT.betterThanYours, 'Their current offer is already better for you than this.');
  assert.ok(!previewWarnings(higher, 'me', c(900)).includes(WARNING_TEXT.betterThanYours));
  assert.ok(!previewWarnings(higher, 'me', c(950)).includes(WARNING_TEXT.betterThanYours));
  assert.ok(!previewWarnings(higher, 'they', c(850)).includes(WARNING_TEXT.betterThanYours));

  let lower = base({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  lower = addOffer(lower, { side: 'they', cents: c(22000), at: 2 });
  assert.ok(previewWarnings(lower, 'me', c(23000)).includes(WARNING_TEXT.betterThanYours));
  assert.ok(!previewWarnings(lower, 'me', c(21000)).includes(WARNING_TEXT.betterThanYours));
});

test('their offer got worse and inside your limit warnings', () => {
  let deal = base();
  deal = addOffer(deal, { side: 'they', cents: c(900), at: 2 });
  assert.ok(previewWarnings(deal, 'they', c(850)).includes(WARNING_TEXT.theirWorse));
  assert.ok(previewWarnings(deal, 'they', c(850)).includes(WARNING_TEXT.insideLimit));
  assert.ok(!previewWarnings(deal, 'they', c(950)).includes(WARNING_TEXT.theirWorse));

  const past = previewWarnings(deal, 'they', c(750));
  assert.ok(past.includes(WARNING_TEXT.theirPastWalkAway));
  assert.ok(!past.includes(WARNING_TEXT.insideLimit));
});

test('at walk-away warning applies to the person at the exact number', () => {
  const deal = base();
  assert.deepEqual(previewWarnings(deal, 'me', c(800)), [WARNING_TEXT.atWalkAway]);
  const past = previewWarnings(deal, 'me', c(799));
  assert.ok(past.includes(WARNING_TEXT.pastWalkAway));
  assert.ok(!past.includes(WARNING_TEXT.atWalkAway));
});

test('more than 30 percent away note uses that side last offer', () => {
  let deal = base();
  deal = addOffer(deal, { side: 'they', cents: c(1000), at: 2 });
  assert.match(awayFromLastNote(deal, 'they', c(600)), /more than 30%/);
  assert.equal(awayFromLastNote(deal, 'they', c(700)), '');
  assert.equal(awayFromLastNote(deal, 'they', c(1300)), '');
  assert.match(awayFromLastNote(deal, 'they', c(1400)), /more than 30%/);
  deal = addOffer(deal, { side: 'me', cents: c(1000), at: 3 });
  assert.match(awayFromLastNote(deal, 'me', c(690)), /more than 30%/);
  assert.match(awayFromLastNote(deal, 'me', c(1310)), /more than 30%/);
});
