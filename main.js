'use strict';

const {
  app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, nativeImage,
  session, screen, dialog, safeStorage, clipboard
} = require('electron');
const path = require('path');
const NAMES = require('./src/names');
const { SettingsStore, DEFAULT_SHORTCUTS } = require('./src/settings-store');
const { buildBounds } = require('./src/overlay-bounds');
const { DealStore } = require('./src/storage');
const { SAFE_ID } = require('./src/deal');
const { createGuards, secureSession } = require('./src/security');
const { createCrashRecovery } = require('./src/crash-recovery');
const { crashQuitDialogOptions } = require('./src/crash-messages');

const GUARDS = createGuards(__dirname);

app.setName(NAMES.APP_NAME);
app.setAppUserModelId(NAMES.APP_ID);
if (!app.isPackaged && process.env[NAMES.ENV_PREFIX + '_USER_DATA']) {
  try { app.setPath('userData', process.env[NAMES.ENV_PREFIX + '_USER_DATA']); } catch { /* ignore */ }
} else if (!app.commandLine.hasSwitch('user-data-dir')) {
  try { app.setPath('userData', path.join(app.getPath('appData'), 'haggister')); } catch { /* ignore */ }
}
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-features', 'MediaRouter,Translate,OptimizationHints,AutofillServerCommunication');

let win = null;
let tray = null;
let settingsStore = null;
let settings = null;
let dealStore = null;
let isQuitting = false;
let quitConfirmed = false;
let hasUnsaved = false;
let shortcutStatus = {};
const crashRecovery = createCrashRecovery({
  load: () => {
    if (!win || win.isDestroyed()) return;
    try { win.loadURL(GUARDS.appUrl).catch(() => {}); } catch { /* ignore */ }
  },
  resetUnsaved: () => { hasUnsaved = false; },
  showQuitDialog: showCrashQuitDialog
});
let boundsTimer = null;
let chosenSize = null;
let manualResizeActive = false;
let boundsDirty = false;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow(false);
  });
}

function trustedEvent(event) {
  if (!win || win.isDestroyed() || !event || event.sender !== win.webContents) return false;
  const frame = event.senderFrame;
  return Boolean(frame && frame === win.webContents.mainFrame && GUARDS.isAppUrl(frame.url));
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!trustedEvent(event)) return { ok: false, error: 'Untrusted sender.' };
    return fn(event, ...args);
  });
}

function sendEvent(type, payload) {
  if (win && !win.isDestroyed()) win.webContents.send('app:event', { type, ...(payload || {}) });
}

function publicSettings() {
  return {
    contentProtection: Boolean(settings.contentProtection),
    shortcuts: { ...settings.shortcuts }
  };
}

function buildAppBounds(stored) {
  const workAreas = screen.getAllDisplays().map((d) => d.workArea);
  const primary = screen.getPrimaryDisplay().workArea;
  return buildBounds(stored, workAreas, primary);
}

function keepOnScreen() {
  if (!win || win.isDestroyed() || !chosenSize) return;
  const cur = win.getBounds();
  const next = buildAppBounds({
    x: cur.x,
    y: cur.y,
    width: chosenSize.width,
    height: chosenSize.height
  });
  if (next.x !== cur.x || next.y !== cur.y || next.width !== cur.width || next.height !== cur.height) {
    win.setBounds(next);
  }
}

function saveChosenBounds() {
  if (!win || win.isDestroyed() || !settings || !chosenSize) return;
  const live = win.getBounds();
  if (!Number.isFinite(live.x) || !Number.isFinite(live.y)) return;
  settings = settingsStore.patch({
    bounds: {
      x: Math.round(live.x),
      y: Math.round(live.y),
      width: chosenSize.width,
      height: chosenSize.height
    }
  });
  boundsDirty = false;
}

function queueBoundsSave() {
  boundsDirty = true;
  clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    boundsTimer = null;
    saveChosenBounds();
  }, 300);
}

function updateChosenSizeFromWindow() {
  if (!win || win.isDestroyed() || !chosenSize) return;
  const live = win.getBounds();
  if (!Number.isFinite(live.width) || !Number.isFinite(live.height)) return;
  chosenSize = {
    width: Math.round(live.width),
    height: Math.round(live.height)
  };
  boundsDirty = true;
}

function flushBoundsSave() {
  if (manualResizeActive) updateChosenSizeFromWindow();
  clearTimeout(boundsTimer);
  boundsTimer = null;
  if (boundsDirty) saveChosenBounds();
}

function onWindowWillResize() {
  // Electron sends will-resize only when the person drags an edge or corner.
  manualResizeActive = true;
}

function onWindowResize() {
  // Only a person's resize may change the chosen size. Rounding from a move is ignored.
  if (!manualResizeActive) return;
  updateChosenSizeFromWindow();
  queueBoundsSave();
}

function onWindowResized() {
  if (!manualResizeActive) return;
  manualResizeActive = false;
  clearTimeout(boundsTimer);
  boundsTimer = null;
  updateChosenSizeFromWindow();
  saveChosenBounds();
}

function onWindowMove() {
  // A left/top edge resize arrives with a move. Keep the size when will-resize was seen.
  if (manualResizeActive) updateChosenSizeFromWindow();
  queueBoundsSave();
}

function showCrashQuitDialog() {
  try {
    dialog.showMessageBoxSync(crashQuitDialogOptions());
  } catch { /* the dialog is best effort; quit still proceeds */ }
  quitConfirmed = true;
  hasUnsaved = false;
  setImmediate(() => app.quit());
}

function applyContentProtection() {
  if (!win || win.isDestroyed()) return;
  try { win.setContentProtection(Boolean(settings.contentProtection)); } catch { /* best effort */ }
}

function trayImage() {
  let img = nativeImage.createFromPath(path.join(__dirname, 'assets', NAMES.TRAY_ICON_FILE));
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
  return img;
}

function showWindow(focus) {
  if (!win || win.isDestroyed()) return;
  try { win.setAlwaysOnTop(true, 'screen-saver'); } catch { /* ignore */ }
  if (focus) {
    win.show();
    win.focus();
  } else {
    win.showInactive();
  }
}

function toggleWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) win.hide();
  else showWindow(false);
}

function openSettingsFromShell() {
  showWindow(true);
  sendEvent('command', { name: 'open-settings' });
}

function newDealFromShell() {
  showWindow(true);
  sendEvent('command', { name: 'new-deal' });
}

function refreshTray() {
  if (!tray) return;
  try {
    tray.setImage(trayImage());
    tray.setToolTip(NAMES.APP_NAME);
    const menu = Menu.buildFromTemplate([
      { label: 'Show / Hide', click: () => toggleWindow() },
      { label: 'New deal', click: () => newDealFromShell() },
      { type: 'separator' },
      { label: 'Settings', click: () => openSettingsFromShell() },
      { type: 'separator' },
      { label: 'Quit', click: () => { app.quit(); } }
    ]);
    tray.setContextMenu(menu);
  } catch { /* tray can be unavailable in some sessions */ }
}

function createTray() {
  if (tray) return;
  try {
    tray = new Tray(trayImage());
    tray.on('click', () => toggleWindow());
    refreshTray();
  } catch { tray = null; }
}

function prettyAccelerator(value) {
  return String(value || '').replace(/CommandOrControl/g, 'Ctrl').replace(/Control/g, 'Ctrl');
}

function registerShortcuts() {
  try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
  shortcutStatus = {};
  const entries = [
    ['toggleOverlay', 'toggle-overlay'],
    ['typeTheir', 'type-their'],
    ['typeMine', 'type-mine'],
    ['hideNow', 'hide-now']
  ];
  const used = new Map();
  for (const [key, action] of entries) {
    const accelerator = settings.shortcuts[key];
    const status = { accelerator, pretty: prettyAccelerator(accelerator), registered: false, reason: '' };
    const norm = String(accelerator || '').toLowerCase();
    if (!norm) {
      status.reason = 'Invalid shortcut';
    } else if (used.has(norm)) {
      status.reason = 'Duplicate of another shortcut';
    } else {
      used.set(norm, key);
      try {
        const ok = globalShortcut.register(accelerator, () => onShortcut(action));
        status.registered = Boolean(ok);
        if (!ok) status.reason = 'Already in use by another program';
      } catch {
        status.reason = 'Invalid shortcut';
      }
    }
    shortcutStatus[key] = status;
  }
  sendEvent('shortcuts', { shortcuts: shortcutStatus });
}

function onShortcut(action) {
  if (action === 'toggle-overlay') { toggleWindow(); return; }
  if (action === 'hide-now') {
    if (win && !win.isDestroyed()) win.hide();
    return;
  }
  if (action === 'type-their') {
    showWindow(true);
    sendEvent('command', { name: 'focus-their' });
    return;
  }
  if (action === 'type-mine') {
    showWindow(true);
    sendEvent('command', { name: 'focus-mine' });
  }
}

function safeStorageAdapter() {
  return {
    isAvailable: () => {
      try { return safeStorage.isEncryptionAvailable(); } catch { return false; }
    },
    encryptString: (plaintext) => safeStorage.encryptString(plaintext),
    decryptString: (buffer) => safeStorage.decryptString(buffer)
  };
}

function registerIpc() {
  handle('app:state', () => ({
    ok: true,
    crashNotice: crashRecovery.takeNotice(),
    hasUnsaved,
    settings: publicSettings(),
    shortcuts: shortcutStatus,
    encryptionAvailable: Boolean(dealStore && dealStore.available()),
    names: {
      appName: NAMES.APP_NAME,
      productName: NAMES.PRODUCT_NAME,
      publisher: NAMES.PUBLISHER,
      contact: NAMES.CONTACT_EMAIL,
      website: NAMES.WEBSITE,
      license: NAMES.LICENSE,
      copyright: NAMES.COPYRIGHT,
      shortNotice: NAMES.SHORT_NOTICE,
      version: app.getVersion()
    }
  }));

  handle('settings:set', (_event, patch) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, error: 'Invalid settings.' };
    const allowed = {};
    if (typeof patch.contentProtection === 'boolean') allowed.contentProtection = patch.contentProtection;
    if (patch.shortcuts && typeof patch.shortcuts === 'object' && !Array.isArray(patch.shortcuts)) {
      const nextShortcuts = { ...settings.shortcuts };
      for (const key of Object.keys(DEFAULT_SHORTCUTS)) {
        if (typeof patch.shortcuts[key] === 'string') {
          const value = patch.shortcuts[key].trim();
          if (!value || value.length > 80) return { ok: false, error: 'Enter a valid shortcut for every action.' };
          nextShortcuts[key] = value;
        }
      }
      allowed.shortcuts = nextShortcuts;
    }
    const beforeShortcuts = JSON.stringify(settings.shortcuts);
    settings = settingsStore.patch(allowed);
    applyContentProtection();
    if (JSON.stringify(settings.shortcuts) !== beforeShortcuts) registerShortcuts();
    sendEvent('settings', { settings: publicSettings() });
    return { ok: true, settings: publicSettings(), shortcuts: shortcutStatus };
  });

  handle('unsaved:set', (_event, flag) => {
    hasUnsaved = Boolean(flag);
    return { ok: true };
  });

  handle('window:hide', () => {
    if (win && !win.isDestroyed()) win.hide();
    return { ok: true };
  });

  handle('deal:save', (_event, deal) => {
    if (!dealStore) return { ok: false, error: 'Saving is not available.' };
    if (!deal || typeof deal !== 'object' || Array.isArray(deal)) {
      return { ok: false, error: 'Invalid deal.' };
    }
    return dealStore.save(deal);
  });

  handle('deal:list', () => {
    if (!dealStore) return { ok: false, error: 'Saved deals are not available.' };
    return dealStore.list();
  });

  handle('deal:open', (_event, payload) => {
    if (!dealStore) return { ok: false, error: 'Saved deals are not available.' };
    const id = payload && typeof payload.id === 'string' ? payload.id : '';
    if (!SAFE_ID.test(id)) return { ok: false, error: 'This saved deal could not be opened.' };
    return dealStore.load(id);
  });

  handle('deal:delete', (_event, payload) => {
    if (!dealStore) return { ok: false, error: 'Saved deals are not available.' };
    const id = payload && typeof payload.id === 'string' ? payload.id : '';
    if (!SAFE_ID.test(id)) return { ok: false, error: 'Invalid saved deal.' };
    return dealStore.remove(id);
  });

  handle('clipboard:copy', (_event, payload) => {
    const text = payload && typeof payload.text === 'string' ? payload.text : '';
    if (!text || text.length > 2000) return { ok: false, error: 'Nothing to copy.' };
    try {
      clipboard.writeText(text);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Copy failed.' };
    }
  });

}

function createWindow() {
  const bounds = buildAppBounds(settings.bounds);
  chosenSize = { width: bounds.width, height: bounds.height };
  manualResizeActive = false;
  boundsDirty = false;
  clearTimeout(boundsTimer);
  boundsTimer = null;
  win = new BrowserWindow({
    ...bounds,
    minWidth: 340,
    minHeight: 420,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: true,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: true,
    title: NAMES.WINDOW_TITLE,
    icon: path.join(__dirname, 'assets', NAMES.ICON_FILE),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      spellcheck: false,
      allowRunningInsecureContent: false,
      webviewTag: false,
      backgroundThrottling: false,
      devTools: false
    }
  });
  try { win.setAlwaysOnTop(true, 'screen-saver'); } catch { /* ignore */ }
  applyContentProtection();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => { if (!GUARDS.isAppUrl(url)) event.preventDefault(); });
  win.webContents.on('will-redirect', (event, url) => { if (!GUARDS.isAppUrl(url)) event.preventDefault(); });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  win.webContents.on('render-process-gone', (_event, details) => {
    if (isQuitting || !win || win.isDestroyed()) return;
    crashRecovery.onRendererGone(details);
  });
  win.on('move', onWindowMove);
  win.on('resize', onWindowResize);
  win.on('will-resize', onWindowWillResize);
  win.on('resized', onWindowResized);
  win.once('ready-to-show', () => showWindow(false));
  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    win = null;
    chosenSize = null;
    manualResizeActive = false;
  });
  win.loadURL(GUARDS.appUrl).catch(() => {});
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  try { Menu.setApplicationMenu(null); } catch { /* ignore */ }
  settingsStore = new SettingsStore(app.getPath('userData'));
  settings = settingsStore.load();
  dealStore = new DealStore({
    directory: path.join(app.getPath('userData'), NAMES.DEALS_FOLDER),
    encryption: safeStorageAdapter()
  });
  secureSession(session.defaultSession, GUARDS.isAppResourceUrl);
  registerIpc();
  createWindow();
  createTray();
  registerShortcuts();
  screen.on('display-removed', () => keepOnScreen());
  screen.on('display-metrics-changed', () => keepOnScreen());
});

app.on('activate', () => {
  if (!gotSingleInstanceLock) return;
  if (!win) createWindow();
  else showWindow(false);
});

app.on('window-all-closed', () => {
  // Keep running in the tray until Quit.
});

app.on('before-quit', (event) => {
  if (hasUnsaved && !quitConfirmed) {
    const choice = dialog.showMessageBoxSync({
      type: 'warning',
      title: NAMES.APP_NAME,
      message: 'You have offers that are not saved.',
      detail: 'Choose Cancel and press "Save this deal" to keep them, or quit without saving.',
      buttons: ['Cancel', 'Quit without saving'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    if (choice !== 1) {
      event.preventDefault();
      return;
    }
    quitConfirmed = true;
  }
  isQuitting = true;
  flushBoundsSave();
  try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
});

app.on('will-quit', () => {
  try { if (tray) tray.destroy(); } catch { /* ignore */ }
  tray = null;
});

