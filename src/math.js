'use strict';

// Pure deal math. No Electron, DOM, network, time, or randomness.
// Rule 1 (as clarified by the product owner): a suggestion may give ground from
// the person's own last offer, but it is never past the walk-away number, never
// better for the person than their own last offer, and always strictly better
// for the person than the other side's current offer.
const { formatMoney } = require('./number-input');

const HIGHER = 'higher';
const LOWER = 'lower';

function isBetter(direction, a, b) {
  return direction === HIGHER ? a > b : a < b;
}

function isAsGoodOrBetter(direction, a, b) {
  return direction === HIGHER ? a >= b : a <= b;
}

function isWorse(direction, a, b) {
  return isBetter(direction, b, a);
}

function isPastWalkAway(deal, cents) {
  return deal.direction === HIGHER
    ? cents < deal.walkAwayCents
    : cents > deal.walkAwayCents;
}

function isAtWalkAway(deal, cents) {
  return cents === deal.walkAwayCents;
}

function insideLimit(deal, cents) {
  return !isPastWalkAway(deal, cents);
}

function roundingStepCents(goalCents) {
  if (goalCents < 10000) return 25; // under 100 -> 0.25
  if (goalCents < 200000) return 1000; // under 2,000 -> 10
  if (goalCents < 5000000) return 10000; // under 50,000 -> 100
  if (goalCents < 50000000) return 50000; // under 500,000 -> 500
  return 100000; // otherwise -> 1,000
}

function roundInFavor(direction, numerator, denominator, step) {
  const scale = step * denominator;
  if (direction === HIGHER) {
    // Higher is better, so round the rational amount up to a whole step.
    return Math.ceil(numerator / scale) * step;
  }
  // Lower is better, so round the rational amount down to a whole step.
  return Math.floor(numerator / scale) * step;
}

function lastOfferBy(offers, side) {
  for (let i = offers.length - 1; i >= 0; i -= 1) {
    if (offers[i].side === side) return offers[i];
  }
  return null;
}

function offersBy(offers, side) {
  return offers.filter((offer) => offer.side === side);
}

function makeResult(deal, kind, message, number, extras = {}) {
  const offers = Array.isArray(deal.offers) ? deal.offers : [];
  const theirOffers = offersBy(offers, 'they');
  const myOffers = offersBy(offers, 'me');
  const theirLast = theirOffers.length ? theirOffers[theirOffers.length - 1].cents : null;
  const yourLast = myOffers.length ? myOffers[myOffers.length - 1].cents : null;
  return {
    kind,
    message,
    number,
    theirLast,
    yourLast,
    goal: deal.goalCents,
    walkAway: deal.walkAwayCents,
    counter: extras.counter === undefined ? null : extras.counter,
    floor: extras.floor === undefined ? null : extras.floor,
    gap: extras.gap === undefined ? null : extras.gap
  };
}

function computeResult(deal) {
  const offers = Array.isArray(deal.offers) ? deal.offers : [];
  const direction = deal.direction;
  const goal = deal.goalCents;
  const walkAway = deal.walkAwayCents;
  const opening = deal.openingCents === undefined ? null : deal.openingCents;

  const theirOffers = offersBy(offers, 'they');
  const myOffers = offersBy(offers, 'me');
  const T = theirOffers.length ? theirOffers[theirOffers.length - 1].cents : null;
  const M = myOffers.length ? myOffers[myOffers.length - 1].cents : null;
  const lastSide = offers.length ? offers[offers.length - 1].side : null;
  const currency = deal.currency || '$';
  const money = (cents) => formatMoney(cents, { currency });

  // a. Their offer meets or beats the goal.
  if (T !== null && isAsGoodOrBetter(direction, T, goal)) {
    return makeResult(deal, 'goal-met', 'Their offer meets your goal.', null);
  }

  // b. The person's last offer is past the walk-away number.
  if (M !== null && isPastWalkAway(deal, M)) {
    return makeResult(deal, 'past-walkaway', 'You are past your walk-away number.', null);
  }

  // c. The last entry is the person's own offer.
  if (lastSide === 'me') {
    return makeResult(deal, 'wait', 'Wait for their answer.', null);
  }

  // d. The person has made no offer yet.
  if (M === null) {
    const start = opening === null ? goal : opening;
    const message = opening === null ? 'Start with this number.' : 'Start with your opening offer.';
    return makeResult(deal, 'start', message, start);
  }

  // e. Their offer is as good as the person's last offer, or better.
  if (T !== null && isAsGoodOrBetter(direction, T, M)) {
    return makeResult(deal, 'their-better', 'Their offer is as good as yours or better.', null);
  }

  // f. Work out a counter.
  const floor = isBetter(direction, M, goal) ? goal : walkAway;
  const gap = Math.abs(M - floor);
  let moveNum = 0;
  let moveDen = 1;

  if (gap > 0) {
    if (theirOffers.length <= 1) {
      // Other side's first offer: a quarter of the gap.
      moveNum = gap;
      moveDen = 4;
    } else {
      const previousT = theirOffers[theirOffers.length - 2].cents;
      if (!isBetter(direction, T, previousT)) {
        // Their latest offer is no better than their one before.
        moveNum = 0;
        moveDen = 1;
      } else {
        const moved = Math.abs(T - previousT);
        // Smaller of how far they just moved and half the gap.
        if (moved * 2 < gap) {
          moveNum = moved;
          moveDen = 1;
        } else {
          moveNum = gap;
          moveDen = 2;
        }
      }
    }
  }

  const step = roundingStepCents(goal);
  const towardFloorSign = direction === HIGHER ? -1 : 1;
  const targetNumerator = M * moveDen + towardFloorSign * moveNum;
  const rounded = roundInFavor(direction, targetNumerator, moveDen, step);
  let counter = direction === HIGHER ? Math.min(M, rounded) : Math.max(M, rounded);

  // Move was positive, but rounding (or the cap at M) brought it back to M.
  if (moveNum > 0 && counter === M) {
    counter = direction === HIGHER
      ? Math.max(floor, M - step)
      : Math.min(floor, M + step);
    counter = direction === HIGHER ? Math.min(M, counter) : Math.max(M, counter);
  }

  // If their offer is as good as the counter or better, take theirs or hold.
  if (T !== null && isAsGoodOrBetter(direction, T, counter)) {
    return makeResult(
      deal,
      'take-theirs',
      `Take theirs, or hold at ${money(M)}.`,
      null,
      { counter, floor, gap }
    );
  }

  if (counter === M) {
    return makeResult(deal, 'hold', `Hold at ${money(M)}.`, M, { counter, floor, gap });
  }

  return makeResult(deal, 'counter', 'Suggested counteroffer.', counter, { counter, floor, gap });
}

module.exports = {
  HIGHER,
  LOWER,
  isBetter,
  isAsGoodOrBetter,
  isWorse,
  isPastWalkAway,
  isAtWalkAway,
  insideLimit,
  roundingStepCents,
  roundInFavor,
  lastOfferBy,
  computeResult
};
