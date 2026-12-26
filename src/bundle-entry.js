'use strict';

const numberInput = require('./number-input');
const math = require('./math');
const warnings = require('./warnings');
const deal = require('./deal');
const offerEntry = require('./offer-entry');
const lines = require('./lines');
const limitsLayout = require('./limits-layout');
const timeFormat = require('./time-format');

window.Haggister = {
  ...numberInput,
  ...math,
  ...warnings,
  ...deal,
  ...lines,
  ...limitsLayout,
  ...timeFormat,
  OfferEntries: offerEntry.OfferEntries
};
