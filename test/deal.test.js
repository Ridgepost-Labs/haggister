'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateSetup,
  createDeal,
  addOffer,
  undoLastOffer,
  toggleTrade,
  updateSetup,
  setupChangeNeedsConfirmation,
  hasUnsavedOffers,
  normalizeLoadedDeal,
  MAX_TRADES
} = require('../src/deal');
const { computeResult } = require('../src/math');

const c = (v) => Math.round(Number(v) * 100);

function setup(overrides = {}) {
  return {
    direction: 'higher',
    currency: '$',
    unit: 'per year',
    goalCents: c(95000),
    walkAwayCents: c(85000),
    openingCents: c(102000),
    trades: [{ id: 't1', name: 'start date', kind: 'offer', used: false }],
    ...overrides
  };
}

test('validates higher and lower setup ordering in plain words', () => {
  assert.equal(validateSetup(setup()).ok, true);
  assert.equal(validateSetup(setup({ openingCents: null })).ok, true);

  const badHigher = validateSetup(setup({ goalCents: c(84000) }));
  assert.equal(badHigher.ok, false);
  assert.match(badHigher.error, /goal must be above the walk-away number/);

  const lowOpening = validateSetup(setup({ openingCents: c(94000) }));
  assert.equal(lowOpening.ok, false);
  assert.match(lowOpening.error, /opening offer must be at least the goal/);

  const lower = setup({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  assert.equal(validateSetup(lower).ok, true);

  const badLower = validateSetup({ ...lower, goalCents: c(21000) });
  assert.equal(badLower.ok, false);
  assert.match(badLower.error, /goal must be below the walk-away number/);

  const highLowerOpening = validateSetup({ ...lower, openingCents: c(19000) });
  assert.equal(highLowerOpening.ok, false);
  assert.match(highLowerOpening.error, /opening offer must be at most the goal/);
});

test('requires goal and walk-away, and limits trade list and labels', () => {
  const missing = validateSetup(setup({ goalCents: null, walkAwayCents: undefined }));
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.goal);
  assert.ok(missing.errors.walkAway);

  const tooMany = setup();
  tooMany.trades = Array.from({ length: MAX_TRADES + 1 }, (_, i) => ({ name: `item ${i}`, kind: 'offer', used: false }));
  assert.match(validateSetup(tooMany).error, /no more than 8/);

  const badKind = setup();
  badKind.trades = [{ name: 'start date', kind: 'other', used: false }];
  assert.match(validateSetup(badKind).error, /I can offer/);

  const defaults = validateSetup(setup({ currency: '', unit: '' }));
  assert.equal(defaults.setup.currency, '$');
  assert.equal(defaults.setup.unit, '');
  assert.match(validateSetup(setup({ currency: '$$$$$' })).error, /currency sign/);
});

test('creates a deal with safe defaults', () => {
  const created = createDeal(setup(), { id: 'deal-1', now: 1000 });
  assert.equal(created.ok, true);
  const deal = created.deal;
  assert.equal(deal.id, 'deal-1');
  assert.equal(deal.savedAt, null);
  assert.equal(deal.offers.length, 0);
  assert.equal(hasUnsavedOffers(deal), false);
  assert.equal(createDeal(setup({ goalCents: c(1), walkAwayCents: c(2) })).ok, false);
});

test('add, undo, trade toggle and exact prior offers', () => {
  const deal = createDeal(setup(), { id: 'deal-2', now: 1000 }).deal;
  const one = addOffer(deal, { side: 'they', cents: c(80000), at: 1100, note: 'first' });
  const two = addOffer(one, { side: 'me', cents: c(102000), at: 1200, note: '<b>note</b>' });

  assert.equal(deal.offers.length, 0);
  assert.equal(one.offers.length, 1);
  assert.equal(two.offers.length, 2);
  assert.equal(two.offers[1].note, '<b>note</b>');
  assert.equal(hasUnsavedOffers(two), true);

  const undone = undoLastOffer(two, 1300);
  assert.deepEqual(undone.offers, one.offers);
  assert.deepEqual(computeResult(undone), computeResult(one));
  assert.equal(undone.offers[0].note, 'first');

  const toggled = toggleTrade(undone, 't1', 1400);
  assert.equal(toggled.trades[0].used, true);
  assert.equal(undone.trades[0].used, false);
  assert.equal(toggleTrade(toggled, 't1').trades[0].used, false);
});

test('rejects invalid offer values', () => {
  const deal = createDeal(setup(), { id: 'deal-3', now: 1000 }).deal;
  assert.throws(() => addOffer(deal, { side: 'them', cents: 100 }), /side/);
  assert.throws(() => addOffer(deal, { side: 'they', cents: 0 }), /valid offer/);
  assert.throws(() => addOffer(deal, { side: 'they', cents: 1.5 }), /valid offer/);
});

test('walk-away changes that are worse need confirmation with old and new numbers', () => {
  const deal = createDeal(setup(), { id: 'deal-4' }).deal;
  const worse = { ...setup(), walkAwayCents: c(80000) };
  assert.equal(setupChangeNeedsConfirmation(deal, worse).required, true);
  assert.equal(setupChangeNeedsConfirmation(deal, worse).oldCents, c(85000));
  assert.equal(setupChangeNeedsConfirmation(deal, worse).newCents, c(80000));
  assert.equal(setupChangeNeedsConfirmation(deal, { ...setup(), walkAwayCents: c(90000) }).required, false);
  assert.equal(setupChangeNeedsConfirmation(deal, setup()).required, false);

  const lower = createDeal(setup({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) }), { id: 'deal-5' }).deal;
  assert.equal(setupChangeNeedsConfirmation(lower, { walkAwayCents: c(22000) }).required, true);
  assert.equal(setupChangeNeedsConfirmation(lower, { walkAwayCents: c(19500) }).required, false);
});

test('updates setup during a deal and keeps direction fixed', () => {
  const deal = createDeal(setup(), { id: 'deal-6' }).deal;
  const withOffer = addOffer(deal, { side: 'they', cents: c(80000), at: 10 });
  const updated = updateSetup(withOffer, { ...setup(), goalCents: c(96000), openingCents: null }, 20);
  assert.equal(updated.ok, true);
  assert.equal(updated.deal.goalCents, c(96000));
  assert.deepEqual(updated.deal.offers, withOffer.offers);
  assert.equal(updated.deal.dirty, true);

  const flipped = updateSetup(deal, { ...setup(), direction: 'lower' }, 20);
  assert.equal(flipped.ok, false);
  assert.match(flipped.error, /cannot be changed/);

  const bad = updateSetup(deal, { ...setup(), goalCents: c(80000) }, 20);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.goal);
});

test('saved deal normalization validates and cleans stored values', () => {
  const deal = createDeal(setup(), { id: 'deal-7', now: 1000 }).deal;
  const withOffer = addOffer(deal, { side: 'they', cents: c(80000), at: 1100, note: 'hello' });
  const loaded = normalizeLoadedDeal({ ...withOffer, savedAt: 1200, name: '  Car deal  ' });
  assert.equal(loaded.name, 'Car deal');
  assert.equal(loaded.savedAt, 1200);
  assert.equal(loaded.dirty, false);
  assert.equal(loaded.offers.length, 1);

  assert.throws(() => normalizeLoadedDeal({ ...withOffer, id: '../bad' }), /id/);
  assert.throws(() => normalizeLoadedDeal({ ...withOffer, goalCents: 1 }), /setup/);
  assert.throws(() => normalizeLoadedDeal({ ...withOffer, offers: [{ side: 'they', cents: -1, at: 1 }] }), /offer/);
});
