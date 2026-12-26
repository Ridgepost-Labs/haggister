'use strict';

// Deterministic lines to say. No AI, no invented facts, no walk-away number,
// and the goal is never described as a goal. Lines work for both directions.
const { isWorse } = require('./math');
const { formatMoney, parseNumberInput } = require('./number-input');
const { cleanText } = require('./deal');

const FALLBACK_TEXTS = [
  "Let's keep talking. What works for you?",
  'Could we find a number that works for both of us?',
  "I'd like to find a way forward. Can you work with my last position?",
  "Let's take a moment and see what we can agree on.",
  'Would you be open to moving closer to my last position?'
];

const NUMBER_TOKEN = /\d[\d,]*(?:\.\d+)?[kKmM]?/g;

function lineContainsWalkAway(line, deal) {
  const tokens = String(line).match(NUMBER_TOKEN) || [];
  for (const token of tokens) {
    const parsed = parseNumberInput(token, { currencySign: '$' });
    if (parsed.ok && parsed.cents === deal.walkAwayCents) return true;
  }
  return false;
}

function hasGoalWord(line) {
  return /\bgoals?\b/i.test(line);
}

function phrase(deal, cents) {
  if (cents === null || cents === undefined) return null;
  // Never put the walk-away number in a line, even when the suggestion equals it.
  if (cents === deal.walkAwayCents) return null;
  let text = formatMoney(cents, { currency: deal.currency || '$' });
  if (deal.unit) text += ` ${deal.unit}`;
  return text;
}

function askTradeLine(deal, numberText) {
  const trades = Array.isArray(deal.trades) ? deal.trades : [];
  for (const trade of trades) {
    if (trade.kind !== 'ask' || trade.used || !trade.name) continue;
    const text = numberText
      ? `I can do ${numberText} if you can include ${trade.name} in return.`
      : `I can be flexible if you can include ${trade.name} in return.`;
    if (!lineContainsWalkAway(text, deal) && !hasGoalWord(text)) {
      return text;
    }
  }
  return null;
}

function candidatesFor(deal, result) {
  const t = phrase(deal, result.theirLast);
  const m = phrase(deal, result.yourLast);
  const n = phrase(deal, result.number);
  const kind = result.kind;

  if (kind === 'start') {
    if (n) {
      return [
        { text: `Could we start at ${n}?`, label: '' },
        { text: `I'd like to begin with ${n}.`, label: '' },
        { text: `My starting number is ${n}. Would that work?`, label: '' }
      ];
    }
    return [];
  }

  if (kind === 'goal-met') {
    if (t) {
      return [
        { text: `That works for me. I accept ${t}.`, label: '' },
        { text: `${t} works for me. Thank you.`, label: '' },
        { text: `I can agree to ${t}. Let's confirm it.`, label: '' }
      ];
    }
    return [
      { text: 'That works for me. I accept your offer.', label: '' },
      { text: 'Your offer works for me. Thank you.', label: '' },
      { text: "I can agree to that. Let's confirm it.", label: '' }
    ];
  }

  if (kind === 'past-walkaway') {
    return [
      { text: "I'd like to pause and revisit the options.", label: '' },
      { text: "Let's take a step back and see what else we can work with.", label: '' },
      { text: 'Can we look at the other things on the table before we continue?', label: '' }
    ];
  }

  if (kind === 'wait') {
    if (m) {
      return [
        { text: `I'm at ${m}. I'll wait to hear your response.`, label: '' },
        { text: `My current offer is ${m}. What do you think?`, label: '' },
        { text: `That's my offer: ${m}. I'd like to hear your answer.`, label: '' }
      ];
    }
    return [
      { text: "I've made my offer. I'll wait to hear your response.", label: '' },
      { text: 'My current offer is on the table. What do you think?', label: '' },
      { text: "I'd like to hear your answer to my offer.", label: '' }
    ];
  }

  if (kind === 'their-better') {
    if (t) {
      return [
        { text: `I can accept ${t}.`, label: '' },
        { text: `${t} works for me. Thank you.`, label: '' },
        { text: `Let's confirm ${t}. That works for me.`, label: '' }
      ];
    }
    return [
      { text: 'I can accept your offer.', label: '' },
      { text: 'Your offer works for me. Thank you.', label: '' },
      { text: "Let's confirm that. That works for me.", label: '' }
    ];
  }

  if (kind === 'take-theirs') {
    const accept = t
      ? [
        { text: `I can accept ${t}. Let's confirm it.`, label: 'Accept' },
        { text: `Let's go with ${t}. Thank you.`, label: 'Accept' }
      ]
      : [
        { text: "I can accept your offer. Let's confirm it.", label: 'Accept' },
        { text: "Let's go with your offer. Thank you.", label: 'Accept' }
      ];
    const hold = m
      ? { text: `I'll hold at ${m} for now.`, label: 'Hold' }
      : { text: "I'll hold at my current position for now.", label: 'Hold' };
    return [accept[0], accept[1], hold];
  }

  if (kind === 'hold') {
    if (m) {
      return [
        { text: `I'll stay at ${m}.`, label: '' },
        { text: `My current offer is ${m}. I'm holding there.`, label: '' },
        { text: `I'd like to hold at ${m} for now.`, label: '' }
      ];
    }
    return [
      { text: "I'll stay at my current position.", label: '' },
      { text: "My current offer is on the table. I'm holding there.", label: '' },
      { text: "I'd like to hold at my current position for now.", label: '' }
    ];
  }

  if (kind === 'counter') {
    const base = n
      ? [
        { text: `Could you do ${n}?`, label: '' },
        { text: `I can offer ${n}. Would that work?`, label: '' },
        { text: `What about ${n}?`, label: '' }
      ]
      : [
        { text: 'Could you work with my last offer?', label: '' },
        { text: 'Would you be able to move closer to my last offer?', label: '' },
        { text: "I'd like to find a middle ground near my last offer.", label: '' }
      ];
    const givesGround = result.yourLast !== null
      && result.number !== null
      && isWorse(deal.direction, result.number, result.yourLast);
    if (givesGround) {
      const askText = askTradeLine(deal, n);
      if (askText) {
        return [base[0], { text: askText, label: '' }, ...base.slice(1)];
      }
    }
    return base;
  }

  return [];
}

function generateLineOptions(deal, result) {
  const candidates = candidatesFor(deal, result).concat(FALLBACK_TEXTS.map((text) => ({ text, label: '' })));
  const options = [];
  const used = new Set();
  for (const candidate of candidates) {
    const text = cleanText(candidate.text, 240);
    if (!text || used.has(text)) continue;
    if (lineContainsWalkAway(text, deal)) continue;
    if (hasGoalWord(text)) continue;
    used.add(text);
    options.push({ text, label: candidate.label || '' });
    if (options.length === 3) break;
  }
  return options.slice(0, 3);
}

function generateLines(deal, result) {
  return generateLineOptions(deal, result).map((option) => option.text);
}

function lineForCopy(option) {
  if (option && typeof option === 'object') return String(option.text || '');
  return String(option || '');
}

module.exports = {
  generateLineOptions,
  generateLines,
  lineForCopy,
  lineContainsWalkAway,
  hasGoalWord
};
