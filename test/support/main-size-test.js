'use strict';

// Runs the real main.js in a hidden harness once per launch. Ten start/move/quit
// cycles at each forced display scaling must keep the saved size exact.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const electronPath = require('electron');
const { SettingsStore } = require('../../src/settings-store');

const harness = path.join(__dirname, 'main-window-harness.js');
const tmpDirs = [];
const scales = [
  { label: '100%', factor: 1 },
  { label: '110%', factor: 1.1 },
  { label: '125%', factor: 1.25 },
  { label: '150%', factor: 1.5 }
];

function makeUserData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'haggister-main-size-'));
  tmpDirs.push(dir);
  return dir;
}

function initSettings(userData) {
  new SettingsStore(userData).patch({ bounds: { x: 100, y: 100, width: 440, height: 720 } });
}

function readBounds(userData) {
  const raw = JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8'));
  return raw.bounds;
}

function runHarness({ factor, mode, userData, env = {} }) {
  const outFile = path.join(os.tmpdir(), `haggister-main-harness-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  const result = spawnSync(electronPath, [
    `--force-device-scale-factor=${factor}`,
    harness
  ], {
    env: {
      ...process.env,
      HAGGISTER_USER_DATA: userData,
      HAGGISTER_MAIN_HARNESS_MODE: mode,
      HAGGISTER_HARNESS_OUT: outFile,
      ...env
    },
    encoding: 'utf8',
    timeout: 45000,
    windowsHide: true
  });
  let state = null;
  try {
    state = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  } catch {
    state = null;
  }
  try { fs.unlinkSync(outFile); } catch { /* ignore */ }
  return { status: result.status, signal: result.signal, stdout: result.stdout, stderr: result.stderr, state };
}

function fail(message, detail) {
  const error = new Error(message);
  if (detail) error.detail = detail;
  throw error;
}

try {
  const moves = [];
  for (const scale of scales) {
    const userData = makeUserData();
    initSettings(userData);
    const sizes = [];
    for (let start = 1; start <= 10; start += 1) {
      const x = 110 + start * 8;
      const y = 80 + start * 5;
      const run = runHarness({
        factor: scale.factor,
        mode: 'move',
        userData,
        env: { HAGGISTER_MOVE_X: String(x), HAGGISTER_MOVE_Y: String(y) }
      });
      if (run.status !== 0 || !run.state) {
        fail(`move harness failed at ${scale.label} start ${start}`, { status: run.status, stderr: run.stderr, state: run.state });
      }
      if (run.state.hiddenAfter !== true) {
        fail(`hidden window became visible at ${scale.label} start ${start}`, run.state);
      }
      const bounds = readBounds(userData);
      sizes.push({ start, width: bounds.width, height: bounds.height, x: bounds.x, y: bounds.y });
      if (bounds.width !== 440 || bounds.height !== 720) {
        fail(`saved size changed at ${scale.label} start ${start}: ${JSON.stringify(bounds)}`, run.state);
      }
    }
    moves.push({ scaling: scale.label, factor: scale.factor, sizes });
  }

  const resizes = [];
  for (const scale of scales) {
    const userData = makeUserData();
    initSettings(userData);
    const run = runHarness({
      factor: scale.factor,
      mode: 'resize',
      userData,
      env: { HAGGISTER_RESIZE_W: '500', HAGGISTER_RESIZE_H: '600' }
    });
    if (run.status !== 0 || !run.state) {
      fail(`resize harness failed at ${scale.label}`, { status: run.status, stderr: run.stderr, state: run.state });
    }
    if (run.state.hiddenAfter !== true) fail(`resize hidden check failed at ${scale.label}`, run.state);
    const bounds = readBounds(userData);
    const after = run.state.boundsAfter;
    resizes.push({ scaling: scale.label, width: bounds.width, height: bounds.height, observedWidth: after.width, observedHeight: after.height, simulated: run.state.simulated });
    if (!after || bounds.width !== after.width || bounds.height !== after.height) {
      fail(`real resize not saved at ${scale.label}: ${JSON.stringify({ bounds, after })}`, run.state);
    }
    if (bounds.width === 440 && bounds.height === 720) {
      fail(`real resize left the default size at ${scale.label}`, run.state);
    }
  }

  const edges = [];
  const edgeNames = ['left', 'right', 'top', 'bottom', 'corner'];
  for (const edge of edgeNames) {
    const userData = makeUserData();
    initSettings(userData);
    const run = runHarness({
      factor: 1.1,
      mode: 'resize-edge',
      userData,
      env: { HAGGISTER_RESIZE_EDGE: edge }
    });
    if (run.status !== 0 || !run.state) {
      fail(`edge resize harness failed at ${edge}`, { status: run.status, stderr: run.stderr, state: run.state });
    }
    if (run.state.hiddenAfter !== true) fail(`edge resize hidden check failed at ${edge}`, run.state);
    const bounds = readBounds(userData);
    const after = run.state.boundsAfter;
    if (!after || bounds.width !== after.width || bounds.height !== after.height) {
      fail(`edge resize not saved at ${edge}: ${JSON.stringify({ bounds, after })}`, run.state);
    }
    if (bounds.width === 440 && bounds.height === 720) {
      fail(`edge resize left the default size at ${edge}`, run.state);
    }
    edges.push({
      edge,
      width: bounds.width,
      height: bounds.height,
      moveEvents: run.state.moveEventsAfterResize,
      simulated: run.state.simulated
    });
  }

  const quitUserData = makeUserData();
  initSettings(quitUserData);
  const quitRun = runHarness({
    factor: 1.1,
    mode: 'resize-quit-immediate',
    userData: quitUserData
  });
  if (quitRun.status !== 0 || !quitRun.state) {
    fail('quit-right-after-left-resize harness failed', { status: quitRun.status, stderr: quitRun.stderr, state: quitRun.state });
  }
  const quitBounds = readBounds(quitUserData);
  const quitAfter = quitRun.state.boundsAfter;
  if (!quitAfter || quitBounds.width !== quitAfter.width || quitBounds.height !== quitAfter.height) {
    fail(`quit right after left resize did not save final size: ${JSON.stringify({ quitBounds, quitAfter })}`, quitRun.state);
  }
  if (quitBounds.width === 440 && quitBounds.height === 720) {
    fail('quit right after left resize left the default size', quitRun.state);
  }
  const quitImmediateLeft = {
    width: quitBounds.width,
    height: quitBounds.height,
    moveEvents: quitRun.state.moveEventsAfterResize,
    simulated: quitRun.state.simulated
  };

  const crashUserData = makeUserData();
  initSettings(crashUserData);
  const crashRun = runHarness({ factor: 1, mode: 'crash', userData: crashUserData });
  if (crashRun.status !== 0 || !crashRun.state) {
    fail('crash harness failed', { status: crashRun.status, stderr: crashRun.stderr, state: crashRun.state });
  }
  const crash = crashRun.state;
  const dialog = crash.dialogCalls && crash.dialogCalls[0];
  if (!dialog || !Array.isArray(dialog.buttons) || dialog.buttons.length !== 1 || dialog.buttons[0] !== 'Quit') {
    fail('crash dialog stand-in did not receive one Quit button', crash);
  }
  if (crash.loadStarts !== 2 || crash.loadStartsAtDialog !== 2) {
    fail('second crash must not reload the page', crash);
  }
  if (crash.hiddenAtDialog !== true) fail('crash window became visible', crash);

  process.stdout.write(`${JSON.stringify({
    ok: true,
    moves,
    resizes,
    edges,
    quitImmediateLeft,
    crash: {
      loadStarts: crash.loadStarts,
      loadStartsAtDialog: crash.loadStartsAtDialog,
      dialogButtons: dialog.buttons,
      dialogMessage: dialog.message,
      hiddenAtDialog: crash.hiddenAtDialog
    }
  }, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`${error.stack || error}\n`);
  if (error.detail) process.stderr.write(`${JSON.stringify(error.detail, null, 2)}\n`);
  process.exitCode = 1;
} finally {
  for (const dir of tmpDirs) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
