'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { DealStore } = require('../src/storage');
const { createDeal, addOffer, undoLastOffer } = require('../src/deal');

const KEY = crypto.createHash('sha256').update('haggister-test-key').digest();
const c = (v) => Math.round(Number(v) * 100);

function aesEncryption(available = true) {
  return {
    isAvailable: () => available,
    encryptString(plaintext) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
      const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return Buffer.concat([iv, tag, body]);
    },
    decryptString(buffer) {
      const buf = Buffer.from(buffer);
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(12, 28);
      const body = buf.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
    }
  };
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'haggister-deals-'));
}

function makeDeal() {
  const created = createDeal({
    direction: 'higher',
    currency: '$',
    unit: 'per year',
    goalCents: c(95000),
    walkAwayCents: c(85000),
    openingCents: c(102000),
    trades: [{ id: 't1', name: 'signing bonus', kind: 'ask', used: false }]
  }, { id: 'deal-test-1', now: 1000 });
  assert.equal(created.ok, true);
  let deal = created.deal;
  deal = addOffer(deal, { side: 'they', cents: c(84000), at: 1100, note: '<b>secret note</b>' });
  deal = { ...deal, name: 'Secret Car Deal', savedAt: null, dirty: true };
  return deal;
}

test('an unsaved deal leaves nothing on disk', () => {
  const dir = tempDir();
  try {
    const store = new DealStore({ directory: dir, encryption: aesEncryption() });
    const deal = makeDeal();
    assert.equal(fs.existsSync(dir), true);
    assert.deepEqual(fs.readdirSync(dir), []);
    assert.equal(deal.offers.length, 1);
    assert.equal(store.list().deals.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('saving encrypts names, numbers and notes; loading round-trips', () => {
  const dir = tempDir();
  try {
    const store = new DealStore({ directory: dir, encryption: aesEncryption(), now: () => 5000 });
    const deal = makeDeal();
    const saved = store.save(deal);
    assert.equal(saved.ok, true);
    assert.equal(saved.id, deal.id);
    assert.equal(saved.name, 'Secret Car Deal');

    const files = fs.readdirSync(dir);
    assert.equal(files.length, 1);
    assert.ok(files[0].endsWith('.haggister'));
    const raw = fs.readFileSync(path.join(dir, files[0]));
    for (const text of ['Secret Car Deal', 'secret note', '<b>', 'signing bonus', '8400000', '84,000', '84000', '95000', '102000']) {
      assert.equal(raw.includes(Buffer.from(text, 'utf8')), false, `raw file leaked ${text}`);
    }

    const loaded = store.load(deal.id);
    assert.equal(loaded.ok, true);
    assert.equal(loaded.deal.name, 'Secret Car Deal');
    assert.equal(loaded.deal.offers[0].note, '<b>secret note</b>');
    assert.equal(loaded.deal.offers[0].cents, c(84000));
    assert.equal(loaded.deal.trades[0].name, 'signing bonus');
    assert.equal(loaded.deal.dirty, false);

    const list = store.list();
    assert.equal(list.ok, true);
    assert.equal(list.deals.length, 1);
    assert.equal(list.deals[0].name, 'Secret Car Deal');
    assert.equal(list.deals[0].damaged, false);
    assert.equal(raw.includes(Buffer.from('Secret Car Deal', 'utf8')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('encryption unavailable refuses to save and writes nothing', () => {
  const dir = tempDir();
  try {
    const store = new DealStore({ directory: dir, encryption: aesEncryption(false) });
    const result = store.save(makeDeal());
    assert.equal(result.ok, false);
    assert.equal(result.code, 'ENCRYPTION_UNAVAILABLE');
    assert.match(result.error, /Encryption is not available/);
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a damaged or cut-short file shows a message and remains on disk', () => {
  const dir = tempDir();
  try {
    const store = new DealStore({ directory: dir, encryption: aesEncryption() });
    const good = makeDeal();
    assert.equal(store.save(good).ok, true);
    const other = store.save({ ...makeDeal(), id: 'deal-test-2', name: 'Second deal' });
    assert.equal(other.ok, true);

    const file = path.join(dir, `${good.id}.haggister`);
    fs.writeFileSync(file, fs.readFileSync(file).subarray(0, 10));

    const loaded = store.load(good.id);
    assert.equal(loaded.ok, false);
    assert.match(loaded.error, /damaged or incomplete/);
    assert.equal(fs.existsSync(file), true);

    const list = store.list();
    assert.equal(list.ok, true);
    assert.equal(list.deals.length, 2);
    const damaged = list.deals.find((item) => item.id === good.id);
    assert.equal(damaged.damaged, true);
    assert.match(damaged.error, /damaged or incomplete/);
    assert.ok(list.deals.find((item) => item.id === other.id && !item.damaged));

    // The app store still works for other deals.
    const fresh = { ...makeDeal(), id: 'deal-test-3', name: 'Fresh deal' };
    assert.equal(store.save(fresh).ok, true);
    assert.equal(store.list().deals.length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a crash during save keeps the last good copy', () => {
  const dir = tempDir();
  try {
    let failWrite = false;
    const wrapper = {
      ...fs,
      mkdirSync: (...args) => fs.mkdirSync(...args),
      readdirSync: (...args) => fs.readdirSync(...args),
      readFileSync: (...args) => fs.readFileSync(...args),
      openSync: (...args) => fs.openSync(...args),
      fsyncSync: (...args) => fs.fsyncSync(...args),
      closeSync: (...args) => fs.closeSync(...args),
      renameSync: (...args) => fs.renameSync(...args),
      unlinkSync: (...args) => fs.unlinkSync(...args),
      writeFileSync: (fd, data, ...rest) => {
        if (failWrite) {
          failWrite = false;
          fs.writeSync(fd, Buffer.from(data).subarray(0, Math.max(1, Math.floor(data.length / 2))));
          throw new Error('simulated crash');
        }
        return fs.writeFileSync(fd, data, ...rest);
      }
    };
    const store = new DealStore({ directory: dir, encryption: aesEncryption(), fs: wrapper });
    const first = makeDeal();
    assert.equal(store.save(first).ok, true);
    const goodRaw = fs.readFileSync(path.join(dir, `${first.id}.haggister`));

    let second = addOffer(first, { side: 'me', cents: c(100000), at: 2100, note: 'new note' });
    second = { ...second, name: 'Unfinished change' };
    failWrite = true;
    const failed = store.save(second);
    assert.equal(failed.ok, false);
    assert.match(failed.error, /last saved copy was kept/);
    assert.deepEqual(fs.readFileSync(path.join(dir, `${first.id}.haggister`)), goodRaw);
    assert.equal(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp')).length, 0);

    const loaded = store.load(first.id);
    assert.equal(loaded.ok, true);
    assert.equal(loaded.deal.name, 'Secret Car Deal');
    assert.equal(loaded.deal.offers.length, 1);

    assert.equal(store.save(second).ok, true);
    const loadedNew = store.load(first.id);
    assert.equal(loadedNew.ok, true);
    assert.equal(loadedNew.deal.name, 'Unfinished change');
    assert.equal(loadedNew.deal.offers.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('delete removes only the chosen saved deal', () => {
  const dir = tempDir();
  try {
    const store = new DealStore({ directory: dir, encryption: aesEncryption() });
    const a = makeDeal();
    const b = { ...makeDeal(), id: 'deal-test-2', name: 'Second deal' };
    assert.equal(store.save(a).ok, true);
    assert.equal(store.save(b).ok, true);
    assert.equal(store.remove(a.id).ok, true);
    assert.equal(store.load(a.id).ok, false);
    assert.equal(store.load(b.id).ok, true);
    assert.equal(store.list().deals.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
