'use strict';

const { nextCrashAction, CRASH_WINDOW_MS } = require('./crash-policy');

function createCrashRecovery({ load, resetUnsaved, showQuitDialog, now = Date.now, windowMs = CRASH_WINDOW_MS }) {
  let lastCrashAt = 0;
  let notice = '';

  function onRendererGone(details) {
    if (details && details.reason === 'clean-exit') return;
    if (typeof resetUnsaved === 'function') resetUnsaved();
    const next = nextCrashAction(lastCrashAt, now(), windowMs);
    lastCrashAt = next.lastCrashAt;
    if (next.action === 'reload-once') {
      notice = 'restarted';
      if (typeof load === 'function') load();
      return;
    }
    notice = '';
    if (typeof showQuitDialog === 'function') showQuitDialog();
  }

  function takeNotice() {
    const current = notice;
    if (notice === 'restarted') notice = '';
    return current;
  }

  return { onRendererGone, takeNotice };
}

module.exports = { createCrashRecovery };
