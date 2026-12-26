'use strict';

const CRASH_WINDOW_MS = 60 * 1000;

function nextCrashAction(lastCrashAt, now, windowMs = CRASH_WINDOW_MS) {
  const stamp = Number.isFinite(now) ? now : Date.now();
  const again = Number.isFinite(lastCrashAt)
    && lastCrashAt > 0
    && stamp - lastCrashAt <= windowMs;
  return {
    action: again ? 'quit-message' : 'reload-once',
    lastCrashAt: stamp
  };
}

module.exports = { CRASH_WINDOW_MS, nextCrashAction };
