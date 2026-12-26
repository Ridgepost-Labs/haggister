'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseNumberInput,
  formatMoney,
  formatPlainAmount,
  MAX_CENTS
} = require('../src/number-input');

function accepts(input, cents, options) {
  const result = parseNumberInput(input, options);
  assert.deepEqual(result, { ok: true, cents }, `expected ${JSON.stringify(input)} to be accepted`);
}

function refuses(input, pattern, options) {
  const result = parseNumberInput(input, options);
  assert.equal(result.ok, false, `expected ${JSON.stringify(input)} to be refused`);
  assert.match(result.error, pattern, `unexpected reason for ${JSON.stringify(input)}: ${result.error}`);
}

test('accepts the required number formats as whole cents', () => {
  accepts('84000', 8400000);
  accepts('84,000', 8400000);
  accepts('$84,000', 8400000);
  accepts('84000.50', 8400050);
  accepts('84k', 8400000);
  accepts('84.5k', 8450000);
  accepts('1.2m', 120000000);
  accepts('$ 84,000', 8400000);
  accepts('84,000.50', 8400050);
  accepts('84.00', 8400);
  accepts('84.5K', 8450000);
  accepts('1.2M', 120000000);
  accepts('0.01', 1);
  accepts('999,999,999.99', MAX_CENTS);
  accepts('0.5k', 50000);
  accepts('0.01k', 1000);
});

test('uses the configured currency sign', () => {
  accepts('€84,000', 8400000, { currencySign: '€' });
  accepts('€ 84,000.50', 8400050, { currencySign: '€' });
  refuses('$84,000', /currency sign €/, { currencySign: '€' });
  refuses('84,000€', /currency sign €/, { currencySign: '€' });
});

test('refuses unclear formats and says why', () => {
  refuses('84.000', /two decimal places/);
  refuses('84,000k', /thousands comma with k or m/);
  refuses('84,000m', /thousands comma with k or m/);
  refuses('84.000k', /exactly three decimal places with k or m/);
  refuses('1.234m', /exactly three decimal places with k or m/);
  refuses('84,00', /commas only to separate thousands/);
  refuses('1,2,3', /commas only to separate thousands/);
  refuses('84,0000', /commas only to separate thousands/);
  refuses('-84000', /Negative numbers are not allowed/);
  refuses('-$84,000', /Negative numbers are not allowed/);
  refuses('$-84000', /Negative numbers are not allowed/);
  refuses('84000 90000', /one number only/);
  refuses('84000 and 90000', /one number only/);
  refuses('84k 90k', /one number only/);
  refuses('$84,000 $90,000', /one number only/);
  refuses('84000/90000', /one number only/);
  refuses('84.5.6', /one decimal point/);
  refuses('0', /greater than zero/);
  refuses('0.00', /greater than zero/);
  refuses('1,000,000,000', /too large/);
  refuses('1000m', /too large/);
  refuses('084000', /start a number with zero/);
  refuses('.5', /before the decimal point/);
  refuses('84k5', /Enter a number/);
  refuses('hello', /Enter a number/);
  refuses('', /Enter a number/);
  refuses('$', /after the currency sign/);
  refuses('84000/year', /Enter a number/);
  refuses('1.2.3m', /one decimal point/);
  refuses('0.000001k', /whole cents/);
  refuses('€84000', /currency sign/);
});

test('rejects non-string and oversized entries', () => {
  assert.equal(parseNumberInput(84000).ok, false);
  assert.equal(parseNumberInput(null).ok, false);
  refuses('1'.repeat(81), /too long/);
});

test('formats whole cents without floating-point values', () => {
  assert.equal(formatMoney(8400000), '$84,000');
  assert.equal(formatMoney(8400050), '$84,000.50');
  assert.equal(formatMoney(8400000, { alwaysCents: true }), '$84,000.00');
  assert.equal(formatMoney(8400000, { currency: '€', unit: 'per year', includeUnit: true }), '€84,000 per year');
  assert.equal(formatPlainAmount(8400050), '84,000.50');
  assert.equal(formatPlainAmount(8400000), '84,000');
  assert.equal(formatMoney(3750), '$37.50');
});
