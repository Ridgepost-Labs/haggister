'use strict';

// Number reading and display. Amounts are always whole cents (safe integers).
const MAX_CENTS = 99999999999n; // 999,999,999.99
const MIN_CENTS = 1n; // 0.01

function fail(error) {
  return { ok: false, error };
}

function formatWhole(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatMoney(cents, options = {}) {
  if (!Number.isSafeInteger(cents)) throw new TypeError('Amount must be whole cents.');
  const currency = typeof options.currency === 'string' ? options.currency : '$';
  const unit = typeof options.unit === 'string' ? options.unit : '';
  const alwaysCents = Boolean(options.alwaysCents);
  const includeUnit = Boolean(options.includeUnit);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  let out = `${negative ? '-' : ''}${currency}${formatWhole(dollars)}`;
  if (alwaysCents || rem !== 0) out += `.${String(rem).padStart(2, '0')}`;
  if (includeUnit && unit) out += ` ${unit}`;
  return out;
}

function formatPlainAmount(cents) {
  if (!Number.isSafeInteger(cents)) throw new TypeError('Amount must be whole cents.');
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const out = formatWhole(dollars);
  return rem === 0 ? out : `${out}.${String(rem).padStart(2, '0')}`;
}

function parseNumberInput(raw, options = {}) {
  if (typeof raw !== 'string') return fail('Enter a number.');
  let text = raw.trim();
  if (!text) return fail('Enter a number.');
  if (text.length > 80) return fail('That entry is too long.');

  if (/^[-\u2212]/.test(text)) return fail('Negative numbers are not allowed.');
  if (text.startsWith('+')) return fail('Do not use a plus sign.');

  const currencySign = typeof options.currencySign === 'string' && options.currencySign
    ? options.currencySign
    : '$';

  if (text.startsWith(currencySign)) {
    text = text.slice(currencySign.length).trimStart();
    if (!text) return fail('Enter a number after the currency sign.');
  } else if (/^[$€£¥₹]/.test(text) && !text.startsWith(currencySign)) {
    return fail(`Put the currency sign ${currencySign} at the beginning, or leave it off.`);
  }

  const extraSign = text.indexOf(currencySign);
  if (extraSign !== -1) {
    const before = text.slice(0, extraSign);
    const after = text.slice(extraSign + currencySign.length);
    if (/\d\s*$/.test(before) && /\d/.test(after)) return fail('Enter one number only.');
    return fail(`Put the currency sign ${currencySign} at the beginning, or leave it off.`);
  }
  if (/^[-\u2212]/.test(text)) return fail('Negative numbers are not allowed.');

  const multiNumber = /\d[\d,.]*[kKmM]?(?:\s+(?:and\s+|or\s+|to\s+)?|\s*(?:and|or|to|\/|&|\+)\s*)\d[\d,.]*/i;
  if (multiNumber.test(text)) return fail('Enter one number only.');

  let body = text;
  let multiplier = 1n;
  const suffix = /^(.*?)\s*([kKmM])$/.exec(text);
  if (suffix) {
    body = suffix[1].trim();
    multiplier = suffix[2].toLowerCase() === 'k' ? 1000n : 1000000n;
    if (!body) return fail('Enter a number before k or m.');
  }

  if (/[a-zA-Z]/.test(body)) {
    return fail('Enter a number, like 84,000 or 84.5k.');
  }
  if (/\s/.test(body)) return fail('Do not put spaces inside the number.');
  if (/[^0-9.,]/.test(body)) return fail('Enter a number, like 84,000 or 84.5k.');

  const plainOk = /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(body);
  const groupedOk = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(body);
  if (!plainOk && !groupedOk) {
    if ((body.match(/\./g) || []).length > 1) return fail('Use only one decimal point.');
    if (body.includes(',')) return fail('Use commas only to separate thousands, like 84,000.');
    if (body.startsWith('.')) return fail('Enter a number before the decimal point.');
    if (/^0\d/.test(body)) return fail('Do not start a number with zero.');
    return fail('Enter a number, like 84,000 or 84.5k.');
  }

  const parts = body.split('.');
  const integerPart = parts[0].replace(/,/g, '');
  const fraction = parts[1] || '';
  if (multiplier !== 1n && body.includes(',')) {
    return fail('Do not use a thousands comma with k or m.');
  }
  if (multiplier !== 1n && fraction.length === 3) {
    return fail('Do not use exactly three decimal places with k or m; that can be mistaken for thousands.');
  }
  if (multiplier === 1n && fraction.length > 2) {
    return fail('Use at most two decimal places.');
  }
  if (fraction.length > 8) {
    return fail('Use fewer decimal places.');
  }

  const digits = `${integerPart}${fraction}`;
  const scaled = BigInt(digits || '0');
  const divisor = 10n ** BigInt(fraction.length);

  // With at most two decimal places, the whole-cent result is always exact.
  const centsBig = multiplier === 1n
    ? (scaled * 100n) / divisor
    : (scaled * multiplier * 100n) / divisor;
  const remainder = multiplier === 1n
    ? (scaled * 100n) % divisor
    : (scaled * multiplier * 100n) % divisor;
  if (remainder !== 0n) return fail('That amount cannot be written as whole cents.');

  if (centsBig < MIN_CENTS) return fail('Enter an amount greater than zero.');
  if (centsBig > MAX_CENTS) return fail('That number is too large. The maximum is 999,999,999.99.');

  return { ok: true, cents: Number(centsBig) };
}

module.exports = {
  MAX_CENTS: Number(MAX_CENTS),
  MIN_CENTS: Number(MIN_CENTS),
  parseNumberInput,
  formatMoney,
  formatPlainAmount,
  formatWhole
};
