'use strict';

// Pure deal state and setup rules. No Electron, DOM, or disk access.
const { HIGHER, LOWER } = require('./math');
const { MAX_CENTS, MIN_CENTS } = require('./number-input');

const MAX_TRADES = 8;
const MAX_TRADE_NAME = 60;
const MAX_NOTE = 120;
const MAX_DEAL_NAME = 80;
const MAX_UNIT = 20;
const MAX_CURRENCY = 4;
const MAX_OFFERS = 5000;
const MAX_WARNING = 200;
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

function cleanText(value, max) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanName(value) {
  return cleanText(value, MAX_DEAL_NAME) || 'Untitled deal';
}

function isCents(value) {
  return Number.isSafeInteger(value) && value >= MIN_CENTS && value <= MAX_CENTS;
}

function makeId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `deal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function validateSetup(input) {
  const errors = {};
  const raw = input && typeof input === 'object' ? input : {};

  if (raw.direction !== HIGHER && raw.direction !== LOWER) {
    errors.direction = 'Choose whether you want a higher or lower number.';
  }

  if (!isCents(raw.goalCents)) errors.goal = 'Enter a goal between 0.01 and 999,999,999.99.';
  if (!isCents(raw.walkAwayCents)) errors.walkAway = 'Enter a walk-away number between 0.01 and 999,999,999.99.';

  let openingCents = null;
  if (raw.openingCents !== null && raw.openingCents !== undefined && raw.openingCents !== '') {
    if (!isCents(raw.openingCents)) {
      errors.opening = 'Enter an opening offer between 0.01 and 999,999,999.99, or leave it empty.';
    } else {
      openingCents = raw.openingCents;
    }
  }

  if (!errors.goal && !errors.walkAway && (raw.direction === HIGHER || raw.direction === LOWER)) {
    if (raw.direction === HIGHER) {
      if (raw.goalCents <= raw.walkAwayCents) {
        errors.goal = 'For a higher number, the goal must be above the walk-away number.';
      }
      if (openingCents !== null && openingCents < raw.goalCents) {
        errors.opening = 'For a higher number, the opening offer must be at least the goal.';
      }
    } else {
      if (raw.goalCents >= raw.walkAwayCents) {
        errors.goal = 'For a lower number, the goal must be below the walk-away number.';
      }
      if (openingCents !== null && openingCents > raw.goalCents) {
        errors.opening = 'For a lower number, the opening offer must be at most the goal.';
      }
    }
  }

  const currencyRaw = raw.currency === undefined || raw.currency === null ? '' : String(raw.currency).trim();
  if (currencyRaw.length > MAX_CURRENCY) errors.currency = `Use no more than ${MAX_CURRENCY} characters for the currency sign.`;
  const currency = currencyRaw || '$';

  const unitRaw = raw.unit === undefined || raw.unit === null ? '' : String(raw.unit).trim();
  if (unitRaw.length > MAX_UNIT) errors.unit = `Use no more than ${MAX_UNIT} characters for the unit.`;
  const unit = cleanText(unitRaw, MAX_UNIT);

  const tradesRaw = Array.isArray(raw.trades) ? raw.trades : [];
  if (tradesRaw.length > MAX_TRADES) {
    errors.trades = `Add no more than ${MAX_TRADES} things to trade.`;
  }
  const trades = [];
  const seenTradeIds = new Set();
  for (let i = 0; i < tradesRaw.length && trades.length < MAX_TRADES; i += 1) {
    const item = tradesRaw[i] && typeof tradesRaw[i] === 'object' ? tradesRaw[i] : {};
    const name = cleanText(item.name, MAX_TRADE_NAME);
    if (!name) continue;
    if (item.kind !== 'offer' && item.kind !== 'ask') {
      errors.trades = 'Choose "I can offer" or "I want to ask for" for every thing to trade.';
      continue;
    }
    let id = typeof item.id === 'string' && SAFE_ID.test(item.id) ? item.id : `trade-${i + 1}`;
    while (seenTradeIds.has(id)) id = `${id}-${i + 1}`;
    seenTradeIds.add(id);
    trades.push({ id, name, kind: item.kind, used: Boolean(item.used) });
  }

  const keys = Object.keys(errors);
  if (keys.length) {
    return { ok: false, errors, error: errors[keys[0]] };
  }

  return {
    ok: true,
    setup: {
      direction: raw.direction,
      currency,
      unit,
      goalCents: raw.goalCents,
      walkAwayCents: raw.walkAwayCents,
      openingCents,
      trades
    }
  };
}

function createDeal(input, options = {}) {
  const checked = validateSetup(input);
  if (!checked.ok) return checked;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const id = typeof options.id === 'string' && SAFE_ID.test(options.id) ? options.id : makeId();
  return {
    ok: true,
    deal: {
      version: 1,
      id,
      name: '',
      ...checked.setup,
      offers: [],
      createdAt: now,
      updatedAt: now,
      savedAt: null,
      dirty: false
    }
  };
}

function cloneDeal(deal) {
  return JSON.parse(JSON.stringify(deal));
}

function addOffer(deal, input) {
  if (!deal || typeof deal !== 'object') throw new Error('No active deal.');
  const side = input && input.side;
  if (side !== 'they' && side !== 'me') throw new Error('Choose a side for the offer.');
  const cents = input && input.cents;
  if (!isCents(cents)) throw new Error('Enter a valid offer.');
  const at = Number.isFinite(input.at) ? input.at : Date.now();
  const note = cleanText(input.note, MAX_NOTE);
  const warnings = Array.isArray(input.warnings)
    ? input.warnings.map((item) => cleanText(item, MAX_WARNING)).filter(Boolean).slice(0, 12)
    : [];
  const next = cloneDeal(deal);
  next.offers.push({
    id: `offer-${next.offers.length + 1}-${at}`,
    side,
    cents,
    at,
    note,
    warnings
  });
  next.updatedAt = at;
  next.dirty = true;
  return next;
}

function undoLastOffer(deal, at = Date.now()) {
  if (!deal || !Array.isArray(deal.offers) || !deal.offers.length) return cloneDeal(deal);
  const next = cloneDeal(deal);
  next.offers.pop();
  next.updatedAt = Number.isFinite(at) ? at : Date.now();
  next.dirty = true;
  return next;
}

function toggleTrade(deal, tradeId, at = Date.now()) {
  const next = cloneDeal(deal);
  let found = false;
  next.trades = next.trades.map((item) => {
    if (item.id !== tradeId) return item;
    found = true;
    return { ...item, used: !item.used };
  });
  if (!found) return next;
  next.updatedAt = Number.isFinite(at) ? at : Date.now();
  next.dirty = true;
  return next;
}

function isWalkAwayWorse(direction, oldCents, newCents) {
  if (!isCents(oldCents) || !isCents(newCents) || oldCents === newCents) return false;
  return direction === HIGHER ? newCents < oldCents : newCents > oldCents;
}

function setupChangeNeedsConfirmation(oldDeal, newSetupInput) {
  const raw = newSetupInput && typeof newSetupInput === 'object' ? newSetupInput : {};
  if (!isCents(raw.walkAwayCents) || !oldDeal) return { required: false };
  if (!isWalkAwayWorse(oldDeal.direction, oldDeal.walkAwayCents, raw.walkAwayCents)) {
    return { required: false };
  }
  return {
    required: true,
    oldCents: oldDeal.walkAwayCents,
    newCents: raw.walkAwayCents
  };
}

function updateSetup(deal, input, at = Date.now()) {
  if (!deal || typeof deal !== 'object') return { ok: false, error: 'No active deal.', errors: {} };
  if (input && input.direction && input.direction !== deal.direction) {
    const errors = { direction: 'The side you want cannot be changed during a deal.' };
    return { ok: false, error: errors.direction, errors };
  }
  const withDirection = { ...(input || {}), direction: deal.direction };
  const checked = validateSetup(withDirection);
  if (!checked.ok) return checked;
  const next = cloneDeal(deal);
  Object.assign(next, checked.setup);
  // Keep trades that still exist, preserving their ids and used ticks.
  next.updatedAt = Number.isFinite(at) ? at : Date.now();
  next.dirty = true;
  return { ok: true, deal: next };
}

function hasUnsavedOffers(deal) {
  if (!deal || !Array.isArray(deal.offers) || !deal.offers.length) return false;
  return !deal.savedAt || Boolean(deal.dirty);
}

function normalizeLoadedDeal(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid saved deal.');
  if (!SAFE_ID.test(raw.id || '')) throw new Error('Invalid saved deal id.');
  const checked = validateSetup(raw);
  if (!checked.ok) throw new Error('Invalid saved deal setup.');
  const now = Date.now();
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : now;
  const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt;
  const savedAt = Number.isFinite(raw.savedAt) ? raw.savedAt : updatedAt;
  const offersRaw = Array.isArray(raw.offers) ? raw.offers : [];
  if (offersRaw.length > MAX_OFFERS) throw new Error('Invalid saved deal offers.');
  const offers = offersRaw.map((offer, index) => {
    if (!offer || typeof offer !== 'object') throw new Error('Invalid saved offer.');
    if (offer.side !== 'they' && offer.side !== 'me') throw new Error('Invalid saved offer.');
    if (!isCents(offer.cents)) throw new Error('Invalid saved offer.');
    if (!Number.isFinite(offer.at)) throw new Error('Invalid saved offer time.');
    const warnings = Array.isArray(offer.warnings)
      ? offer.warnings.map((item) => cleanText(item, MAX_WARNING)).filter(Boolean).slice(0, 12)
      : [];
    return {
      id: typeof offer.id === 'string' && SAFE_ID.test(offer.id) ? offer.id : `offer-${index + 1}`,
      side: offer.side,
      cents: offer.cents,
      at: offer.at,
      note: cleanText(offer.note, MAX_NOTE),
      warnings
    };
  });
  return {
    version: 1,
    id: raw.id,
    name: cleanName(raw.name),
    ...checked.setup,
    offers,
    createdAt,
    updatedAt,
    savedAt,
    dirty: false
  };
}

function savedDealPayload(deal) {
  const normalized = normalizeLoadedDeal({
    ...deal,
    savedAt: deal.savedAt || Date.now(),
    name: cleanName(deal.name)
  });
  return normalized;
}

module.exports = {
  MAX_TRADES,
  MAX_TRADE_NAME,
  MAX_NOTE,
  MAX_DEAL_NAME,
  MAX_UNIT,
  MAX_CURRENCY,
  MAX_OFFERS,
  SAFE_ID,
  cleanText,
  cleanName,
  isCents,
  makeId,
  validateSetup,
  createDeal,
  cloneDeal,
  addOffer,
  undoLastOffer,
  toggleTrade,
  isWalkAwayWorse,
  setupChangeNeedsConfirmation,
  updateSetup,
  hasUnsavedOffers,
  normalizeLoadedDeal,
  savedDealPayload
};
