'use strict';

const {
  isBetter,
  isWorse,
  isPastWalkAway,
  isAsGoodOrBetter,
  lastOfferBy,
  computeResult
} = require('./math');

const WARNING_TEXT = Object.freeze({
  pastWalkAway: 'This is past your walk-away number.',
  theirPastWalkAway: 'Their offer is still past your walk-away number.',
  movedTwice: "You moved twice in a row. They haven't answered your last offer.",
  movedMore: 'You moved more than they did.',
  theirWorse: 'Their offer got worse.',
  insideLimit: 'Their offer is inside your limit. You could accept it.',
  meetsGoal: 'Their offer meets your goal.',
  atWalkAway: 'You are at your walk-away number. There is no room left.',
  betterThanYours: 'Their current offer is already better for you than this.'
});

function sideLastMove(deal, side) {
  const offers = deal.offers.filter((offer) => offer.side === side);
  if (offers.length < 2) return { move: 0, latest: offers.length ? offers[0].cents : null };
  const previous = offers[offers.length - 2].cents;
  const latest = offers[offers.length - 1].cents;
  if (!isBetter(deal.direction, latest, previous)) return { move: 0, latest };
  return { move: Math.abs(latest - previous), latest };
}

function currentSuggestionNumber(deal) {
  const result = computeResult(deal);
  if (result.number !== null) return result.number;
  if (result.kind === 'take-theirs') return result.yourLast;
  return null;
}

function previewWarnings(deal, side, cents) {
  const list = [];
  if (side !== 'they' && side !== 'me') return list;

  const offers = deal.offers;
  const myLast = lastOfferBy(offers, 'me');
  const theirLast = lastOfferBy(offers, 'they');
  const theirOffers = offers.filter((offer) => offer.side === 'they');

  if (side === 'me') {
    if (isPastWalkAway(deal, cents)) {
      list.push(WARNING_TEXT.pastWalkAway);
    }

    const givesGround = Boolean(myLast && isWorse(deal.direction, cents, myLast.cents));
    if (givesGround) {
      const lastEntry = offers.length ? offers[offers.length - 1] : null;
      if (lastEntry && lastEntry.side === 'me') {
        list.push(WARNING_TEXT.movedTwice);
      }
      if (theirOffers.length >= 2) {
        const suggested = currentSuggestionNumber(deal);
        if (suggested !== null && isWorse(deal.direction, cents, suggested)) {
          list.push(WARNING_TEXT.movedMore);
        }
      }
    }

    if (theirLast && isWorse(deal.direction, cents, theirLast.cents)) {
      list.push(WARNING_TEXT.betterThanYours);
    }

    if (cents === deal.walkAwayCents) {
      list.push(WARNING_TEXT.atWalkAway);
    }
  } else {
    if (isPastWalkAway(deal, cents)) {
      list.push(WARNING_TEXT.theirPastWalkAway);
    } else if (isAsGoodOrBetter(deal.direction, cents, deal.goalCents)) {
      list.push(WARNING_TEXT.meetsGoal);
    } else {
      list.push(WARNING_TEXT.insideLimit);
    }
    if (theirLast && isWorse(deal.direction, cents, theirLast.cents)) {
      list.push(WARNING_TEXT.theirWorse);
    }
  }

  return list;
}

function awayFromLastNote(deal, side, cents) {
  if (side !== 'they' && side !== 'me') return '';
  const last = lastOfferBy(deal.offers, side);
  if (!last) return '';
  const distance = Math.abs(cents - last.cents);
  if (distance * 100 > 30 * last.cents) {
    return side === 'they'
      ? 'This is more than 30% away from their last offer.'
      : 'This is more than 30% away from your last offer.';
  }
  return '';
}

module.exports = {
  WARNING_TEXT,
  previewWarnings,
  awayFromLastNote,
  sideLastMove,
  currentSuggestionNumber
};
