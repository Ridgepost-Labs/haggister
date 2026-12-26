'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { OfferEntries } = require('../src/offer-entry');
const { createDeal } = require('../src/deal');

const c = (v) => Math.round(Number(v) * 100);

function deal(overrides = {}) {
  return createDeal({
    direction: 'higher',
    currency: '$',
    unit: '',
    goalCents: c(95000),
    walkAwayCents: c(85000),
    openingCents: c(102000),
    trades: [],
    ...overrides
  }, { id: 'entry-deal', now: 1 }).deal;
}

test('Enter once previews and Enter again saves; no offer without a preview', () => {
  const d = deal();
  const entries = new OfferEntries({ now: () => 5000 });
  entries.setText('they', '80,000');

  const first = entries.pressEnter('they', d);
  assert.equal(first.action, 'preview');
  assert.equal(first.preview.cents, c(80000));
  assert.equal(first.preview.note, '');
  assert.equal(entries.get('they').text, '80,000');

  const second = entries.pressEnter('they', d);
  assert.equal(second.action, 'saved');
  assert.equal(second.side, 'they');
  assert.equal(second.cents, c(80000));
  assert.equal(second.at, 5000);
  assert.equal(entries.get('they').preview, null);
  assert.equal(entries.get('they').text, '');
});

test('changing the number after a preview needs a new preview', () => {
  const d = deal();
  const entries = new OfferEntries({ now: () => 9 });
  entries.setText('they', '80000');
  assert.equal(entries.pressEnter('they', d).action, 'preview');
  entries.setText('they', '81000');
  assert.equal(entries.get('they').preview, null);
  const next = entries.pressEnter('they', d);
  assert.equal(next.action, 'preview');
  assert.equal(next.preview.cents, c(81000));
  const saved = entries.pressEnter('they', d);
  assert.equal(saved.action, 'saved');
  assert.equal(saved.cents, c(81000));
});

test('changing the note after a preview also needs a new preview', () => {
  const entries = new OfferEntries();
  const d = deal();
  entries.setText('me', '100000');
  entries.setNote('me', 'first note');
  assert.equal(entries.pressEnter('me', d).action, 'preview');
  entries.setNote('me', 'edited note');
  assert.equal(entries.get('me').preview, null);
  assert.equal(entries.pressEnter('me', d).action, 'preview');
  assert.equal(entries.get('me').preview.note, 'edited note');
});

test('Esc cancels the preview and leaves the text for editing', () => {
  const entries = new OfferEntries();
  const d = deal();
  entries.setText('they', '80000');
  entries.pressEnter('they', d);
  assert.ok(entries.get('they').preview);
  entries.cancel('they');
  assert.equal(entries.get('they').preview, null);
  assert.equal(entries.get('they').text, '80000');
  assert.equal(entries.pressEnter('they', d).action, 'preview');
});

test('invalid number shows an error and cannot save', () => {
  const entries = new OfferEntries();
  const d = deal();
  entries.setText('they', '84.000');
  const result = entries.pressEnter('they', d);
  assert.equal(result.action, 'error');
  assert.match(result.error, /two decimal places/);
  assert.equal(entries.get('they').preview, null);
  assert.equal(entries.get('they').error, result.error);
});

test('your own offer past walk-away needs separate confirmation after the preview', () => {
  const entries = new OfferEntries({ now: () => 77 });
  const d = deal();
  entries.setText('me', '84000');
  const preview = entries.pressEnter('me', d);
  assert.equal(preview.action, 'preview');
  assert.equal(preview.preview.pastWalkAway, true);
  assert.ok(preview.preview.warnings.includes('This is past your walk-away number.'));

  const second = entries.pressEnter('me', d);
  assert.equal(second.action, 'confirm');
  assert.equal(entries.get('me').preview.cents, c(84000));
  assert.equal(entries.confirmPastWalkAway('me', d).action, 'saved');
  assert.equal(entries.get('me').preview, null);
});

test('cancel after a past-walk-away preview does not save and confirmation needs preview', () => {
  const entries = new OfferEntries();
  const d = deal();
  assert.equal(entries.confirmPastWalkAway('me', d).action, 'error');
  entries.setText('me', '84000');
  entries.pressEnter('me', d);
  entries.pressEnter('me', d);
  entries.cancel('me');
  assert.equal(entries.get('me').preview, null);
  assert.equal(entries.confirmPastWalkAway('me', d).action, 'error');
  assert.equal(entries.get('me').text, '84000');
});

test('preview carries warnings and the 30 percent note at preview time', () => {
  const { addOffer } = require('../src/deal');
  const entries = new OfferEntries();
  let d = deal();
  d = addOffer(d, { side: 'they', cents: c(100000), at: 2 });
  entries.setText('they', '50000');
  const result = entries.pressEnter('they', d);
  assert.equal(result.action, 'preview');
  assert.ok(result.preview.warnings.includes('Their offer is still past your walk-away number.'));
  assert.ok(result.preview.warnings.includes('Their offer got worse.'));
  assert.match(result.preview.distanceNote, /more than 30%/);
});
