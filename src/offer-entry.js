'use strict';

// Two-step offer entry: Enter previews the number, Enter again saves it,
// Esc cancels. Editing after a preview clears the preview and requires a new one.
const { parseNumberInput } = require('./number-input');
const { isPastWalkAway } = require('./math');
const { previewWarnings, awayFromLastNote } = require('./warnings');
const { MAX_NOTE, cleanText } = require('./deal');

class OfferEntries {
  constructor(options = {}) {
    this.parse = options.parse || parseNumberInput;
    this.now = options.now || (() => Date.now());
    this.fields = {
      they: this.emptyField(),
      me: this.emptyField()
    };
  }

  emptyField() {
    return { text: '', note: '', preview: null, error: '' };
  }

  checkSide(side) {
    if (side !== 'they' && side !== 'me') throw new Error('Unknown offer side.');
  }

  get(side) {
    this.checkSide(side);
    return { ...this.fields[side], preview: this.fields[side].preview ? { ...this.fields[side].preview } : null };
  }

  setText(side, text) {
    this.checkSide(side);
    const field = this.fields[side];
    field.text = String(text === null || text === undefined ? '' : text).slice(0, 80);
    field.preview = null;
    field.error = '';
  }

  setNote(side, note) {
    this.checkSide(side);
    const field = this.fields[side];
    field.note = cleanText(note, MAX_NOTE);
    field.preview = null;
    field.error = '';
  }

  cancel(side) {
    this.checkSide(side);
    const field = this.fields[side];
    field.preview = null;
    field.error = '';
  }

  reset(side) {
    this.checkSide(side);
    this.fields[side] = this.emptyField();
  }

  resetAll() {
    this.fields = { they: this.emptyField(), me: this.emptyField() };
  }

  preview(side, deal) {
    this.checkSide(side);
    const field = this.fields[side];
    const parsed = this.parse(field.text, { currencySign: deal.currency || '$' });
    if (!parsed.ok) {
      field.error = parsed.error;
      field.preview = null;
      return { action: 'error', error: parsed.error };
    }
    const cents = parsed.cents;
    const preview = {
      side,
      cents,
      note: cleanText(field.note, MAX_NOTE),
      warnings: previewWarnings(deal, side, cents),
      distanceNote: awayFromLastNote(deal, side, cents),
      pastWalkAway: side === 'me' && isPastWalkAway(deal, cents)
    };
    field.preview = preview;
    field.error = '';
    return { action: 'preview', preview: { ...preview } };
  }

  pressEnter(side, deal) {
    this.checkSide(side);
    const field = this.fields[side];
    if (field.preview) {
      if (side === 'me' && field.preview.pastWalkAway) {
        return { action: 'confirm', preview: { ...field.preview } };
      }
      return this.finishSave(side);
    }
    return this.preview(side, deal);
  }

  confirmPastWalkAway(side, deal) {
    this.checkSide(side);
    if (side !== 'me') return { action: 'error', error: 'Only your own offer needs this confirmation.' };
    const field = this.fields[side];
    if (!field.preview || !field.preview.pastWalkAway) {
      return { action: 'error', error: 'Preview the offer before confirming it.' };
    }
    return this.finishSave(side);
  }

  finishSave(side) {
    const field = this.fields[side];
    const preview = field.preview;
    if (!preview) return { action: 'error', error: 'Preview the offer before saving it.' };
    const result = {
      action: 'saved',
      side,
      cents: preview.cents,
      note: preview.note,
      warnings: preview.warnings.slice(),
      at: this.now()
    };
    this.fields[side] = this.emptyField();
    return result;
  }
}

module.exports = { OfferEntries };
