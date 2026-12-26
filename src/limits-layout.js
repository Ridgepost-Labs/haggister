'use strict';

// Single-line limits marker layout. The person's better side is always right.
// When limits are hidden, the scale is computed from offers only.
const { formatMoney } = require('./number-input');

function buildLimitView(options) {
  const direction = options.direction === 'lower' ? 'lower' : 'higher';
  const goalCents = options.goalCents;
  const walkAwayCents = options.walkAwayCents;
  const theirLast = options.theirLast === undefined ? null : options.theirLast;
  const yourLast = options.yourLast === undefined ? null : options.yourLast;
  const currency = options.currency || '$';
  const hideLimits = Boolean(options.hideLimits);
  const money = (cents) => formatMoney(cents, { currency });

  const domain = [];
  if (!hideLimits) domain.push(goalCents, walkAwayCents);
  if (theirLast !== null) domain.push(theirLast);
  if (yourLast !== null) domain.push(yourLast);
  const hasDomain = domain.length > 0;
  const min = hasDomain ? Math.min(...domain) : 0;
  const max = hasDomain ? Math.max(...domain) : 0;
  const span = max - min;

  const position = (cents) => {
    if (cents === null || cents === undefined) return null;
    if (!hasDomain) return null;
    if (span === 0) return 50;
    const t = direction === 'higher' ? (cents - min) / span : (max - cents) / span;
    return Math.max(0, Math.min(100, t * 100));
  };

  const markers = {
    goal: hideLimits
      ? { visible: false, pos: null, label: '' }
      : { visible: true, pos: position(goalCents), label: `Goal ${money(goalCents)}` },
    walk: hideLimits
      ? { visible: false, pos: null, label: '' }
      : { visible: true, pos: position(walkAwayCents), label: `Walk-away ${money(walkAwayCents)}` },
    theirs: theirLast !== null
      ? { visible: true, pos: position(theirLast), label: `Theirs ${money(theirLast)}` }
      : { visible: false, pos: null, label: '' },
    yours: yourLast !== null
      ? { visible: true, pos: position(yourLast), label: `Yours ${money(yourLast)}` }
      : { visible: false, pos: null, label: '' }
  };

  let srText;
  if (hideLimits) {
    const parts = [];
    if (theirLast !== null) parts.push(`Their last offer: ${money(theirLast)}`);
    if (yourLast !== null) parts.push(`Your last offer: ${money(yourLast)}`);
    srText = `Limits hidden. ${parts.length ? `${parts.join('; ')}.` : 'No offers yet.'}`;
  } else {
    const parts = [`Goal: ${money(goalCents)}`, `Walk-away: ${money(walkAwayCents)}`];
    if (theirLast !== null) parts.push(`Their last offer: ${money(theirLast)}`);
    if (yourLast !== null) parts.push(`Your last offer: ${money(yourLast)}`);
    srText = `${parts.join('; ')}.`;
  }

  return { markers, srText, hideLimits };
}

module.exports = { buildLimitView };
