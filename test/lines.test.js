'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { generateLines, generateLineOptions, lineForCopy, lineContainsWalkAway } = require('../src/lines');
const { computeResult } = require('../src/math');
const { createDeal, addOffer } = require('../src/deal');

const c = (v) => Math.round(Number(v) * 100);

const BANNED_LINE = /better than where i was|reached the edge|can't go further|need to stay near my last position|walk[- ]?away|\blimit\b|final offer|take less|pay more|best i can|can't do more|no more room/i;

function newDeal(overrides = {}) {
  const created = createDeal({
    direction: 'higher',
    currency: '$',
    unit: '',
    goalCents: c(95000),
    walkAwayCents: c(85000),
    openingCents: c(102000),
    trades: [],
    ...overrides
  }, { id: 'lines-deal', now: 1 });
  assert.equal(created.ok, true);
  return created.deal;
}

function offer(deal, side, value, at = 2) {
  return addOffer(deal, { side, cents: c(value), at, note: '' });
}

function checkLines(deal, result) {
  const lines = generateLines(deal, result);
  assert.equal(lines.length, 3);
  for (const line of lines) {
    assert.equal(typeof line, 'string');
    assert.ok(line.trim().length > 0);
    assert.ok(!lineContainsWalkAway(line, deal), `walk-away leaked: ${line}`);
    assert.ok(!/\bgoals?\b/i.test(line), `goal word leaked: ${line}`);
    assert.ok(!BANNED_LINE.test(line), `limit hint or weak line leaked: ${line}`);
  }
  return lines;
}

test('every result kind gives three safe lines across the worked examples', () => {
  let d = newDeal();
  checkLines(d, computeResult(d));
  d = offer(d, 'they', 80000, 2); checkLines(d, computeResult(d));
  d = offer(d, 'me', 102000, 3); checkLines(d, computeResult(d));
  d = offer(d, 'they', 84000, 4); const counter = computeResult(d); assert.equal(counter.kind, 'counter'); checkLines(d, counter);
  d = offer(d, 'me', 98500, 5); checkLines(d, computeResult(d));
  d = offer(d, 'they', 87000, 6); checkLines(d, computeResult(d));
  d = offer(d, 'me', 97000, 7); checkLines(d, computeResult(d));
  d = offer(d, 'they', 87000, 8); const hold = computeResult(d); assert.equal(hold.kind, 'hold'); checkLines(d, hold);
  d = offer(d, 'they', 95000, 9); const met = computeResult(d); assert.equal(met.kind, 'goal-met'); checkLines(d, met);

  let e = newDeal({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  e = offer(e, 'me', 17000, 2);
  e = offer(e, 'they', 22000, 3);
  e = offer(e, 'me', 17200, 4);
  e = offer(e, 'they', 20000, 5);
  const worse = computeResult(e); checkLines(e, worse);

  let f = newDeal({ goalCents: c(100), walkAwayCents: c(80), openingCents: c(120) });
  f = offer(f, 'they', 90, 2);
  f = offer(f, 'me', 90, 3);
  f = offer(f, 'they', 95, 4);
  const better = computeResult(f); assert.equal(better.kind, 'their-better'); checkLines(f, better);

  let g = newDeal();
  g = offer(g, 'they', 300, 2);
  g = offer(g, 'me', 400, 3);
  g = offer(g, 'they', 350, 4);
  g = offer(g, 'me', 390, 5);
  const past = computeResult(g); assert.equal(past.kind, 'past-walkaway'); checkLines(g, past);
});

test('take theirs or hold offers two Accept lines and one Hold line without mixing numbers', () => {
  let d = newDeal({ goalCents: c(1000), walkAwayCents: c(850), openingCents: c(1200) });
  d = offer(d, 'they', 900, 2);
  d = offer(d, 'me', 1000, 3);
  d = offer(d, 'they', 950, 4);
  const result = computeResult(d);
  assert.equal(result.kind, 'take-theirs');
  assert.equal(result.theirLast, c(950));
  assert.equal(result.yourLast, c(1000));

  const options = generateLineOptions(d, result);
  assert.equal(options.length, 3);
  assert.deepEqual(options.map((option) => option.label), ['Accept', 'Accept', 'Hold']);
  for (const option of options.slice(0, 2)) {
    assert.match(option.text, /\$950/);
    assert.ok(!option.text.includes('$1,000'), `accept line mentions hold number: ${option.text}`);
    assert.ok(!/\bhold\b/i.test(option.text), `accept line mentions holding: ${option.text}`);
    assert.ok(!/\bor\b/i.test(option.text), `accept line offers an alternative: ${option.text}`);
  }
  assert.match(options[2].text, /\$1,000/);
  assert.ok(!options[2].text.includes('$950'), `hold line mentions their number: ${options[2].text}`);
  assert.ok(!/\baccept\b/i.test(options[2].text), `hold line mentions accepting: ${options[2].text}`);

  assert.equal(lineForCopy(options[0]), options[0].text);
  assert.ok(!lineForCopy(options[0]).includes('Accept'));
  assert.equal(lineForCopy(options[2]), options[2].text);
  assert.ok(!lineForCopy(options[2]).includes('Hold'));
});

test('take theirs when their offer equals walk-away keeps labels and hides that number', () => {
  let d = newDeal({ goalCents: c(1000), walkAwayCents: c(850), openingCents: c(1200) });
  d = offer(d, 'me', 860, 2);
  d = offer(d, 'they', 850, 3);
  const result = computeResult(d);
  assert.equal(result.kind, 'take-theirs');
  assert.equal(result.theirLast, c(850));
  assert.equal(result.yourLast, c(860));
  const options = generateLineOptions(d, result);
  assert.equal(options.length, 3);
  assert.deepEqual(options.map((option) => option.label), ['Accept', 'Accept', 'Hold']);
  assert.ok(!/\$850\b/.test(options[0].text) && !/\$850\b/.test(options[1].text));
  assert.match(options[2].text, /\$860/);
  assert.ok(!/\$850\b/.test(options[2].text), `walk-away number leaked: ${options[2].text}`);
  assert.ok(!/\baccept\b/i.test(options[2].text));
  assert.ok(!/\bhold\b/i.test(options[0].text) && !/\bhold\b/i.test(options[1].text));
});

test('counter gives ground and includes an unused ask item in return', () => {
  let d = newDeal({
    trades: [
      { id: 't1', name: 'start date', kind: 'offer', used: false },
      { id: 't2', name: 'signing bonus', kind: 'ask', used: false }
    ]
  });
  d = offer(d, 'they', 80000, 2);
  d = offer(d, 'me', 102000, 3);
  d = offer(d, 'they', 84000, 4);
  const result = computeResult(d);
  assert.equal(result.kind, 'counter');
  const lines = checkLines(d, result);
  assert.ok(lines.some((line) => line.includes('signing bonus')), `expected ask item in: ${JSON.stringify(lines)}`);
  assert.ok(lines.some((line) => line.includes('$98,500')));
});

test('used ask item and offer-only items are not requested', () => {
  let d = newDeal({
    trades: [
      { id: 't1', name: 'start date', kind: 'offer', used: false },
      { id: 't2', name: 'signing bonus', kind: 'ask', used: true }
    ]
  });
  d = offer(d, 'they', 80000, 2);
  d = offer(d, 'me', 102000, 3);
  d = offer(d, 'they', 84000, 4);
  const lines = checkLines(d, computeResult(d));
  assert.ok(!lines.some((line) => line.includes('signing bonus')));
  assert.ok(!lines.some((line) => line.includes('start date')));
});

test('no line contains the walk-away number even when the counter equals it', () => {
  let d = newDeal({
    goalCents: c(100),
    walkAwayCents: c(80),
    openingCents: c(120),
    trades: [{ id: 't1', name: 'delivery', kind: 'ask', used: false }]
  });
  d = offer(d, 'they', 60, 2);
  d = offer(d, 'me', 90, 3);
  d = offer(d, 'they', 70, 4);
  const result = computeResult(d);
  assert.equal(result.kind, 'counter');
  assert.equal(result.number, c(80));
  const lines = checkLines(d, result);
  for (const line of lines) {
    assert.ok(!/\$80(?![,\d])/.test(line), `walk-away amount leaked: ${line}`);
    assert.ok(!/80\b/.test(line) || !line.includes('$80'), line);
  }
  assert.ok(lines.some((line) => line.includes('delivery')), 'ask item still included without the number');
});

test('ask trade whose name contains the walk-away amount is skipped', () => {
  let d = newDeal({
    trades: [{ id: 't1', name: '85,000 signing bonus', kind: 'ask', used: false }]
  });
  d = offer(d, 'they', 80000, 2);
  d = offer(d, 'me', 102000, 3);
  d = offer(d, 'they', 84000, 4);
  const lines = checkLines(d, computeResult(d));
  assert.ok(!lines.some((line) => line.includes('85,000')));
  assert.ok(!lines.some((line) => line.includes('signing bonus')));
});

test('HTML in a trade name stays literal text in a line', () => {
  let d = newDeal({
    trades: [{ id: 't1', name: '<b>bonus</b>', kind: 'ask', used: false }]
  });
  d = offer(d, 'they', 80000, 2);
  d = offer(d, 'me', 102000, 3);
  d = offer(d, 'they', 84000, 4);
  const lines = checkLines(d, computeResult(d));
  assert.ok(lines.some((line) => line.includes('<b>bonus</b>')));
});

test('counter that equals the goal uses the number without calling it a goal', () => {
  let d = newDeal({ direction: 'lower', goalCents: c(18000), walkAwayCents: c(20500), openingCents: c(17000) });
  d = offer(d, 'me', 17000, 2);
  d = offer(d, 'they', 22000, 3);
  d = offer(d, 'me', 17900, 4);
  d = offer(d, 'they', 21500, 5);
  const result = computeResult(d);
  assert.equal(result.kind, 'counter');
  assert.equal(result.number, c(18000));
  const lines = checkLines(d, result);
  assert.ok(lines.some((line) => line.includes('$18,000')));
});
