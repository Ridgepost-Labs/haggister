'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { nextCrashAction, CRASH_WINDOW_MS } = require('../src/crash-policy');
const { createCrashRecovery } = require('../src/crash-recovery');
const { crashQuitDialogOptions } = require('../src/crash-messages');

test('first crash reloads once and resets the clock', () => {
  const first = nextCrashAction(0, 1000000);
  assert.equal(first.action, 'reload-once');
  assert.equal(first.lastCrashAt, 1000000);
  assert.equal(CRASH_WINDOW_MS, 60000);
});

test('second crash within a minute asks for the quit message', () => {
  const second = nextCrashAction(1000000, 1000000 + 30000);
  assert.equal(second.action, 'quit-message');
  assert.equal(nextCrashAction(1000000, 1000000 + 60000).action, 'quit-message');
  assert.equal(nextCrashAction(1000000, 1000000 + 60001).action, 'reload-once');
});

test('a crash after more than a minute is treated as a fresh crash', () => {
  const later = nextCrashAction(1000000, 1000000 + 5 * 60000);
  assert.equal(later.action, 'reload-once');
  assert.equal(later.lastCrashAt, 1000000 + 5 * 60000);
});

test('crash controller reloads once, resets unsaved, then asks for the quit message', () => {
  let now = 1000000;
  let loads = 0;
  let resets = 0;
  let dialogs = 0;
  const recovery = createCrashRecovery({
    load: () => { loads += 1; },
    resetUnsaved: () => { resets += 1; },
    showQuitDialog: () => { dialogs += 1; },
    now: () => now
  });
  recovery.onRendererGone({ reason: 'clean-exit' });
  assert.equal(loads, 0);
  assert.equal(resets, 0);

  recovery.onRendererGone({ reason: 'crashed' });
  assert.equal(loads, 1);
  assert.equal(resets, 1);
  assert.equal(recovery.takeNotice(), 'restarted');
  assert.equal(recovery.takeNotice(), '');

  now += 5000;
  recovery.onRendererGone({ reason: 'crashed' });
  assert.equal(loads, 1);
  assert.equal(resets, 2);
  assert.equal(dialogs, 1);
  assert.equal(recovery.takeNotice(), '');
  assert.equal(recovery.takeNotice(), '');
});

test('crash quit dialog asks for Quit and nothing else', () => {
  const options = crashQuitDialogOptions();
  assert.deepEqual(options.buttons, ['Quit']);
  assert.equal(options.defaultId, 0);
  assert.match(options.message, /crashed again/i);
  assert.match(options.detail, /Quit/i);
});
