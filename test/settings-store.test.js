'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SettingsStore, DEFAULT_SHORTCUTS } = require('../src/settings-store');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'haggister-settings-'));
}

test('settings default to content protection on and the required shortcuts', () => {
  const dir = tempDir();
  try {
    const store = new SettingsStore(dir);
    const s = store.load();
    assert.equal(s.contentProtection, true);
    assert.deepEqual(s.shortcuts, DEFAULT_SHORTCUTS);
    assert.equal(s.bounds, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('settings persist only settings and ignore deal-like keys', () => {
  const dir = tempDir();
  try {
    const store = new SettingsStore(dir);
    const patched = store.patch({
      contentProtection: false,
      shortcuts: { typeTheir: 'Ctrl+Alt+Y' },
      bounds: { x: 10, y: 20, width: 400, height: 600 },
      deals: [{ note: 'secret', cents: 123456 }],
      goalCents: 123456
    });
    assert.equal(patched.contentProtection, false);
    assert.equal(patched.shortcuts.typeTheir, 'Ctrl+Alt+Y');
    assert.equal(patched.shortcuts.typeMine, 'Ctrl+Alt+F7');
    const raw = fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');
    assert.ok(!raw.includes('secret'));
    assert.ok(!raw.includes('goalCents'));
    assert.ok(!raw.includes('123456'));
    assert.ok(raw.includes('contentProtection'));
    assert.ok(raw.includes('typeTheir'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a damaged settings file falls back to defaults', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), '{not json', 'utf8');
    const s = new SettingsStore(dir).load();
    assert.equal(s.contentProtection, true);
    assert.deepEqual(s.shortcuts, DEFAULT_SHORTCUTS);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
