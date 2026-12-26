'use strict';

// Electron main-process harness that loads the real main.js with a hidden window,
// replaces dialogs with stand-ins, and records one move, resize or crash flow.
const { app, BrowserWindow, dialog, globalShortcut, screen } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const mode = process.env.HAGGISTER_MAIN_HARNESS_MODE || 'move';
const outFile = process.env.HAGGISTER_HARNESS_OUT;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const state = {
  mode,
  hidden: null,
  scale: null,
  dialogCalls: [],
  loadStarts: 0,
  loadFinishes: 0
};
let mainWin = null;
let started = false;
let secondCrashStarted = false;
let moveEvents = 0;

function writeState() {
  if (!outFile) return;
  try {
    state.hidden = Boolean(mainWin && !mainWin.isDestroyed() && mainWin.isVisible() === false);
    state.scale = screen.getPrimaryDisplay().scaleFactor;
    fs.writeFileSync(outFile, JSON.stringify(state, null, 2), 'utf8');
  } catch { /* harness result write is best effort */ }
}

// Never show or focus the test window.
for (const method of ['show', 'showInactive', 'focus']) {
  BrowserWindow.prototype[method] = function noShow() {};
}
// Do not claim the user's global shortcuts during the harness run.
globalShortcut.register = () => true;
globalShortcut.unregisterAll = () => {};

// Replace the blocking crash dialog with a stand-in so nothing opens on screen.
dialog.showMessageBoxSync = (options) => {
  state.dialogCalls.push(options);
  state.loadStartsAtDialog = state.loadStarts;
  state.loadFinishesAtDialog = state.loadFinishes;
  state.hiddenAtDialog = Boolean(mainWin && !mainWin.isDestroyed() && mainWin.isVisible() === false);
  return 0;
};
dialog.showMessageBox = async (options) => {
  state.dialogCalls.push(options);
  return { response: 0, checkboxChecked: false };
};

function simulateManualResize(newBounds, emitResized = true) {
  // Electron does not send will-resize or resized for a size set from code, so this
  // test sends them to stand in for a person dragging a window edge or corner.
  state.simulated = 'will-resize and resized emitted around setBounds';
  mainWin.emit('will-resize', { preventDefault() {} }, newBounds);
  mainWin.setBounds(newBounds);
  if (emitResized) mainWin.emit('resized');
}

function edgeBounds(before, edge) {
  const delta = 60;
  if (edge === 'left') return { x: before.x + delta, y: before.y, width: before.width - delta, height: before.height };
  if (edge === 'right') return { x: before.x, y: before.y, width: before.width - delta, height: before.height };
  if (edge === 'top') return { x: before.x, y: before.y + delta, width: before.width, height: before.height - delta };
  if (edge === 'bottom') return { x: before.x, y: before.y, width: before.width, height: before.height - delta };
  if (edge === 'corner') return { x: before.x + delta, y: before.y + delta, width: before.width - delta, height: before.height - delta };
  throw new Error(`Unknown edge: ${edge}`);
}

async function runMoveOrResize() {
  await sleep(650);
  state.boundsBefore = mainWin.getBounds();
  state.hiddenBefore = mainWin.isVisible() === false;
  if (mode === 'resize') {
    const width = Number(process.env.HAGGISTER_RESIZE_W || 500);
    const height = Number(process.env.HAGGISTER_RESIZE_H || 600);
    const target = { x: mainWin.getBounds().x, y: mainWin.getBounds().y, width, height };
    simulateManualResize(target);
    await sleep(450);
  } else if (mode === 'resize-edge') {
    const edge = process.env.HAGGISTER_RESIZE_EDGE || 'left';
    const target = edgeBounds(state.boundsBefore, edge);
    moveEvents = 0;
    simulateManualResize(target);
    state.moveEventsAfterResize = moveEvents;
    await sleep(450);
  } else if (mode === 'resize-quit-immediate') {
    const target = edgeBounds(state.boundsBefore, 'left');
    moveEvents = 0;
    simulateManualResize(target);
    state.moveEventsAfterResize = moveEvents;
    state.boundsAfter = mainWin.getBounds();
    state.hiddenAfter = mainWin.isVisible() === false;
    writeState();
    app.quit();
    return;
  } else {
    const x = Number(process.env.HAGGISTER_MOVE_X || 160);
    const y = Number(process.env.HAGGISTER_MOVE_Y || 120);
    mainWin.setPosition(x, y);
    await sleep(650);
  }
  state.boundsAfter = mainWin.getBounds();
  state.hiddenAfter = mainWin.isVisible() === false;
  writeState();
  app.quit();
}

async function runCrashFlow() {
  if (!started) {
    started = true;
    await sleep(650);
    state.loadStartsBeforeFirst = state.loadStarts;
    state.loadFinishesBeforeFirst = state.loadFinishes;
    mainWin.webContents.forcefullyCrashRenderer();
    return;
  }
  if (!secondCrashStarted) {
    secondCrashStarted = true;
    await sleep(600);
    state.loadStartsBeforeSecond = state.loadStarts;
    state.loadFinishesBeforeSecond = state.loadFinishes;
    mainWin.webContents.forcefullyCrashRenderer();
  }
}

app.on('browser-window-created', (_event, win) => {
  mainWin = win;
  win.on('move', () => { moveEvents += 1; });
  win.webContents.on('did-start-loading', () => { state.loadStarts += 1; });
  win.webContents.on('did-finish-load', () => {
    state.loadFinishes += 1;
    if (!mainWin || mainWin.isDestroyed()) return;
    if (mode === 'crash') runCrashFlow().catch(() => {});
    else if (!started) {
      started = true;
      runMoveOrResize().catch((error) => {
        state.error = String((error && error.stack) || error);
        writeState();
        app.exit(1);
      });
    }
  });
});

app.on('will-quit', () => {
  writeState();
});

require(path.join(root, 'main.js'));