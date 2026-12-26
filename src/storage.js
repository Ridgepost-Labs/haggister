'use strict';

// Encrypted saved deals. Never falls back to plain text.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const NAMES = require('./names');
const { SAFE_ID, cleanName, savedDealPayload, normalizeLoadedDeal } = require('./deal');

const FORMAT = 'haggister-deal';
const FORMAT_VERSION = 1;

class DealStore {
  constructor(options) {
    if (!options || typeof options.directory !== 'string' || !options.directory) {
      throw new Error('A deal directory is required.');
    }
    this.directory = options.directory;
    this.encryption = options.encryption || null;
    this.fs = options.fs || fs;
    this.path = options.path || path;
    this.now = options.now || (() => Date.now());
    this.randomId = options.randomId || (() => crypto.randomUUID());
  }

  available() {
    try {
      return Boolean(this.encryption && this.encryption.isAvailable());
    } catch {
      return false;
    }
  }

  fileFor(id) {
    if (!SAFE_ID.test(id)) throw new Error('Invalid deal id.');
    return this.path.join(this.directory, `${id}${NAMES.DEAL_EXTENSION}`);
  }

  save(deal) {
    if (!this.available()) {
      return {
        ok: false,
        code: 'ENCRYPTION_UNAVAILABLE',
        error: 'Encryption is not available on this computer, so this deal was not saved.'
      };
    }
    let prepared;
    let plaintext;
    let encrypted;
    try {
      const now = this.now();
      prepared = savedDealPayload({
        ...deal,
        savedAt: deal.savedAt || now,
        name: cleanName(deal.name)
      });
      if (!prepared.id || !SAFE_ID.test(prepared.id)) prepared.id = this.randomId();
      plaintext = JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, deal: prepared });
      const raw = this.encryption.encryptString(plaintext);
      encrypted = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
      if (!encrypted || !encrypted.length) throw new Error('Empty encrypted payload.');
    } catch {
      return { ok: false, code: 'SAVE_FAILED', error: 'The deal could not be saved. The last saved copy was kept.' };
    }

    let target;
    try {
      target = this.fileFor(prepared.id);
      this.fs.mkdirSync(this.directory, { recursive: true });
    } catch {
      return { ok: false, code: 'SAVE_FAILED', error: 'The deal could not be saved. The last saved copy was kept.' };
    }

    const temp = this.path.join(
      this.directory,
      `${NAMES.TMP_PREFIX}${prepared.id}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.tmp`
    );
    let fd = null;
    try {
      fd = this.fs.openSync(temp, 'w');
      this.fs.writeFileSync(fd, encrypted);
      this.fs.fsyncSync(fd);
      this.fs.closeSync(fd);
      fd = null;
      this.fs.renameSync(temp, target);
    } catch {
      if (fd !== null) {
        try { this.fs.closeSync(fd); } catch { /* ignore */ }
      }
      try { this.fs.unlinkSync(temp); } catch { /* ignore */ }
      return { ok: false, code: 'SAVE_FAILED', error: 'The deal could not be saved. The last saved copy was kept.' };
    }

    return {
      ok: true,
      id: prepared.id,
      name: prepared.name,
      savedAt: prepared.savedAt,
      updatedAt: prepared.updatedAt
    };
  }

  load(id) {
    if (typeof id !== 'string' || !SAFE_ID.test(id)) {
      return { ok: false, code: 'DAMAGED', error: 'This saved deal is damaged or incomplete and could not be opened.' };
    }
    if (!this.available()) {
      return {
        ok: false,
        code: 'ENCRYPTION_UNAVAILABLE',
        error: 'Encryption is not available on this computer, so this saved deal cannot be opened.'
      };
    }
    let file;
    let buffer;
    try {
      file = this.fileFor(id);
      buffer = this.fs.readFileSync(file);
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return { ok: false, code: 'NOT_FOUND', error: 'This saved deal was not found.' };
      }
      return { ok: false, code: 'DAMAGED', error: 'This saved deal is damaged or incomplete and could not be opened.' };
    }

    let parsed;
    try {
      const plaintext = this.encryption.decryptString(buffer);
      if (typeof plaintext !== 'string') throw new Error('Invalid plaintext.');
      parsed = JSON.parse(plaintext);
    } catch {
      return { ok: false, code: 'DAMAGED', error: 'This saved deal is damaged or incomplete and could not be opened.' };
    }
    if (!parsed || parsed.format !== FORMAT || parsed.version !== FORMAT_VERSION) {
      return { ok: false, code: 'DAMAGED', error: 'This saved deal is damaged or incomplete and could not be opened.' };
    }
    try {
      const deal = normalizeLoadedDeal(parsed.deal);
      if (deal.id !== id) throw new Error('Saved deal id mismatch.');
      return { ok: true, deal };
    } catch {
      return { ok: false, code: 'DAMAGED', error: 'This saved deal is damaged or incomplete and could not be opened.' };
    }
  }

  list() {
    let entries;
    try {
      entries = this.fs.readdirSync(this.directory);
    } catch (error) {
      if (error && error.code === 'ENOENT') return { ok: true, deals: [] };
      return { ok: false, error: 'Saved deals could not be listed.' };
    }

    const deals = [];
    const available = this.available();
    for (const file of entries) {
      if (!file.endsWith(NAMES.DEAL_EXTENSION)) continue;
      const id = file.slice(0, -NAMES.DEAL_EXTENSION.length);
      if (!SAFE_ID.test(id)) {
        deals.push({
          id: null,
          name: 'Damaged saved deal',
          damaged: true,
          error: 'This saved deal has an invalid name and could not be opened.'
        });
        continue;
      }
      if (!available) {
        deals.push({
          id,
          name: 'Saved deal',
          unavailable: true,
          damaged: false,
          error: 'Encryption is not available on this computer, so saved deals cannot be opened.'
        });
        continue;
      }
      const loaded = this.load(id);
      if (loaded.ok) {
        deals.push({
          id,
          name: loaded.deal.name || 'Untitled deal',
          updatedAt: loaded.deal.updatedAt,
          savedAt: loaded.deal.savedAt,
          damaged: false
        });
      } else {
        deals.push({
          id,
          name: 'Damaged saved deal',
          damaged: true,
          error: loaded.error || 'This saved deal is damaged or incomplete and could not be opened.'
        });
      }
    }
    deals.sort((a, b) => {
      if (a.damaged !== b.damaged) return a.damaged ? 1 : -1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return { ok: true, deals };
  }

  remove(id) {
    if (typeof id !== 'string' || !SAFE_ID.test(id)) {
      return { ok: false, error: 'Invalid saved deal.' };
    }
    try {
      this.fs.unlinkSync(this.fileFor(id));
      return { ok: true };
    } catch (error) {
      if (error && error.code === 'ENOENT') return { ok: true };
      return { ok: false, error: 'The saved deal could not be deleted.' };
    }
  }
}

module.exports = { DealStore, FORMAT, FORMAT_VERSION };
