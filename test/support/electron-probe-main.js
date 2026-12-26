'use strict';

// Hidden-window probe. Never calls show(), so no window appears over the desktop.
const { app, BrowserWindow, ipcMain, session, safeStorage, clipboard, Menu } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const root = path.resolve(__dirname, '..', '..');
const NAMES = require(path.join(root, 'src', 'names'));
const { createGuards, secureSession } = require(path.join(root, 'src', 'security'));
const { SettingsStore } = require(path.join(root, 'src', 'settings-store'));
const { DealStore } = require(path.join(root, 'src', 'storage'));
const { SAFE_ID } = require(path.join(root, 'src', 'deal'));
const { createCrashRecovery } = require('../../src/crash-recovery');
const { RealInput } = require('./real-input');
const runLayout = require('./layout-limits-checks');
const runWarnings = require('./warning-line-checks');
const runHeldEnter = require('./held-enter-checks');
const runSavedCrash = require('./saved-crash-checks');
const { crashQuitDialogOptions } = require('../../src/crash-messages');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'haggister-electron-probe-'));
const userData = path.join(tmpRoot, 'userdata');
const downloadsDir = path.join(tmpRoot, 'downloads');
fs.mkdirSync(userData, { recursive: true });
fs.mkdirSync(downloadsDir, { recursive: true });
app.setPath('userData', userData);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-http-cache');

const guards = createGuards(root);
let mainWin = null;
let server = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let checkCount = 0;

function assert(condition, message) {
  checkCount += 1;
  if (!condition) throw new Error(`Probe assertion failed: ${message}`);
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!mainWin || event.sender !== mainWin.webContents) return { ok: false, error: 'Untrusted sender.' };
    return fn(event, ...args);
  });
}

async function run() {
  const settingsStore = new SettingsStore(userData);
  let settings = settingsStore.load();
  const encryption = {
    isAvailable: () => {
      try { return safeStorage.isEncryptionAvailable(); } catch { return false; }
    },
    encryptString: (plaintext) => safeStorage.encryptString(plaintext),
    decryptString: (buffer) => safeStorage.decryptString(buffer)
  };
  const dealStore = new DealStore({
    directory: path.join(userData, NAMES.DEALS_FOLDER),
    encryption
  });
  assert(dealStore.available(), 'safeStorage encryption should be available in this Windows session');

  const publicSettings = () => ({ contentProtection: settings.contentProtection, shortcuts: settings.shortcuts });
  let proxyHasUnsaved = false;
  let proxyCrashLoads = 0;
  let proxyQuitDialog = null;
  const crashRecovery = createCrashRecovery({
    load: () => {
      proxyCrashLoads += 1;
      if (!mainWin || mainWin.isDestroyed()) return;
      try { mainWin.loadURL(guards.appUrl).catch(() => {}); } catch { /* ignore */ }
    },
    resetUnsaved: () => { proxyHasUnsaved = false; },
    showQuitDialog: () => { proxyQuitDialog = crashQuitDialogOptions(); }
  });
  handle('app:state', () => ({
    ok: true,
    crashNotice: crashRecovery.takeNotice(),
    hasUnsaved: proxyHasUnsaved,
    crashLoads: proxyCrashLoads,
    quitDialog: proxyQuitDialog,
    settings: publicSettings(),
    shortcuts: {},
    encryptionAvailable: dealStore.available(),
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
    settings = settingsStore.patch(patch && typeof patch === 'object' ? patch : {});
    return { ok: true, settings: publicSettings(), shortcuts: {} };
  });
  handle('unsaved:set', (_event, flag) => { proxyHasUnsaved = Boolean(flag); return { ok: true }; });
  handle('window:hide', () => ({ ok: true }));
  handle('deal:save', (_event, deal) => dealStore.save(deal));
  handle('deal:list', () => dealStore.list());
  handle('deal:open', (_event, payload) => {
    const id = payload && typeof payload.id === 'string' ? payload.id : '';
    if (!SAFE_ID.test(id)) return { ok: false, error: 'Invalid saved deal.' };
    return dealStore.load(id);
  });
  handle('deal:delete', (_event, payload) => {
    const id = payload && typeof payload.id === 'string' ? payload.id : '';
    if (!SAFE_ID.test(id)) return { ok: false, error: 'Invalid saved deal.' };
    return dealStore.remove(id);
  });
  handle('clipboard:copy', (_event, payload) => {
    const text = payload && typeof payload.text === 'string' ? payload.text : '';
    if (!text || text.length > 2000) return { ok: false, error: 'Nothing to copy.' };
    clipboard.writeText(text);
    return { ok: true };
  });

  secureSession(session.defaultSession, guards.isAppResourceUrl);
  session.defaultSession.setDownloadPath(downloadsDir);
  Menu.setApplicationMenu(null);

  mainWin = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    width: 460,
    height: 760,
    frame: false,
    webPreferences: {
      preload: guards.preloadPath,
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
  mainWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWin.webContents.on('will-navigate', (event, url) => { if (!guards.isAppUrl(url)) event.preventDefault(); });
  mainWin.webContents.on('will-redirect', (event, url) => { if (!guards.isAppUrl(url)) event.preventDefault(); });
  mainWin.webContents.on('will-attach-webview', (event) => event.preventDefault());
  mainWin.webContents.on('render-process-gone', (_event, details) => {
    if (!mainWin || mainWin.isDestroyed()) return;
    crashRecovery.onRendererGone(details);
  });
  const pageErrors = [];
  mainWin.webContents.on('console-message', (...args) => {
    let level = args[1];
    let message = args[2];
    if (args[1] && typeof args[1] === 'object') { level = args[1].level; message = args[1].message; }
    if (String(level) === 'error' || level === 3) {
      if (/Uncaught|Unhandled|TypeError|ReferenceError|SyntaxError|RangeError/.test(String(message))) pageErrors.push(String(message));
    }
  });
  await mainWin.loadURL(guards.appUrl);
  await sleep(350);
  await mainWin.webContents.executeJavaScript(`window.__probeErrors = [];
    window.addEventListener('error', (event) => { window.__probeErrors.push(String((event.error && event.error.stack) || event.message)); });
    window.addEventListener('unhandledrejection', (event) => { window.__probeErrors.push(String((event.reason && event.reason.message) || event.reason)); });
    true;`, true);
  assert(mainWin.isVisible() === false, 'probe window must stay hidden');

  const exec = (code) => mainWin.webContents.executeJavaScript(code, true);
  const assertNoPageErrors = async (label) => {
    const inPage = await exec('window.__probeErrors || []');
    const all = pageErrors.concat(Array.isArray(inPage) ? inPage : []).map(String);
    assert(all.length === 0, `${label}: uncaught page error: ${all.join(' | ')}`);
  };

  assert((await exec('document.title')) === NAMES.APP_NAME, 'title comes from names file');
  assert((await exec('Boolean(window.Haggister && window.desktopApi)')) === true, 'preload and bundle loaded');
  assert((await exec("Boolean(document.querySelector('meta[http-equiv=\\'Content-Security-Policy\\']'))")) === true, 'CSP meta exists');

  // Permission requests and checks are refused without touching a microphone.
  const permissions = await exec(`(async () => {
    const out = {};
    try { out.notification = await Notification.requestPermission(); } catch { out.notification = 'error'; }
    try {
      const p = await navigator.permissions.query({ name: 'geolocation' });
      out.geolocationPermission = p.state;
    } catch { out.geolocationPermission = 'error'; }
    try {
      out.geolocation = await new Promise((resolve) => navigator.geolocation.getCurrentPosition(
        () => resolve('granted'),
        (error) => resolve('denied:' + error.code),
        { timeout: 1200 }
      ));
    } catch { out.geolocation = 'error'; }
    return out;
  })()`);
  assert(permissions.notification === 'denied', `Notification permission was ${permissions.notification}`);
  assert(permissions.geolocationPermission === 'denied', `geolocation check was ${permissions.geolocationPermission}`);
  assert(permissions.geolocation === 'denied:1', `geolocation request was ${permissions.geolocation}`);

  // A hidden page with no CSP still cannot reach a local HTTP server: webRequest cancels.
  let hits = 0;
  server = http.createServer((_req, res) => {
    hits += 1;
    res.writeHead(200, { 'Content-Type': 'image/gif' });
    res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  let requestBlocked = false;
  try {
    const response = await Promise.race([
      session.defaultSession.fetch(`http://127.0.0.1:${port}/pixel`),
      new Promise((_resolve, reject) => setTimeout(() => reject(new Error('timeout')), 2000))
    ]);
    await response.text();
  } catch {
    requestBlocked = true;
  }
  await sleep(200);
  await new Promise((resolve) => server.close(resolve));
  server = null;
  assert(hits === 0, `webRequest let ${hits} HTTP request(s) through`);
  assert(requestBlocked, 'network request should be refused');
  // Download attempt must not produce a file.
  await exec(`(() => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['probe'], { type: 'text/plain' }));
    a.download = 'probe.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  })()`);
  await sleep(500);
  assert(fs.readdirSync(downloadsDir).length === 0, 'download should be blocked');

  // Full UI flow in the hidden window.
  const pageCode = fs.readFileSync(path.join(__dirname, 'probe-page.js'), 'utf8');
  const page = await exec(`(async () => { try { return await ${pageCode}; } catch (error) { return { __probeError: String(error && error.stack || error) }; } })()`);
  if (page && page.__probeError) throw new Error(page.__probeError);
  assert(page.title === NAMES.APP_NAME, 'title rendered from names');
  assert(page.invalidSetupStayedOnSetup, 'invalid setup must not start');
  assert(/goal must be above the walk-away number/.test(page.invalidSetupError), `setup error: ${page.invalidSetupError}`);
  assert(page.dealStarted, 'deal screen should show');
  assert(page.startSuggestion === '$102,000', `start suggestion ${page.startSuggestion}`);
  assert(page.previewShown && page.previewText.includes('Preview: They offered $80,000.00'), 'preview number not shown in full');
  assert(page.offersBeforeSecondEnter === 0, 'first Enter must not save');
  assert(page.offersAfterTheySaved === 1 && page.suggestionAfterTheyFirst === '$102,000', 'second Enter should save their offer');
  assert(page.offersAfterOwnPreview === 1, 'own offer preview must not save');
  assert(page.offersAfterOwnSaved === 2, 'own offer should save after second Enter');
  assert(page.htmlNoteText === '<img src=x onerror="window.__xss=1">', `note text was ${page.htmlNoteText}`);
  assert(page.noteHasImgElement === false, 'HTML note created an element');
  assert(page.xssRan === false, 'HTML note executed');
  assert(page.suggestionAfterOwn === '—' && page.waitMessage === 'Wait for their answer.', 'wait state mismatch');
  assert(page.counterPreviewText.includes('Preview: They offered $84,000.00'), 'counter preview missing full number');
  assert(page.counterPreviewText.includes('Their offer is still past your walk-away number.'), 'preview warning missing');
  assert(page.counterPreviewHasIcon === true, 'preview warning icon missing');
  assert(page.offersDuringCounterPreview === 2, 'counter preview must not save');
  assert(page.offersAfterCounterSaved === 3, 'counter offer should save');
  assert(page.counterSuggestion === '$98,500', `counter was ${page.counterSuggestion}`);
  assert(page.counterLines.length === 3 && page.counterLinesDistinct, 'three distinct lines required');
  assert(page.linesNoWalkAway, 'walk-away number leaked into a line');
  assert(page.linesNoGoalWord, 'goal was described as a goal');
  assert(page.askIncluded, 'unused ask item should be requested in return');
  assert(page.askLineText.includes('signing bonus') && page.askLineText.includes('$98,500'), `ask line: ${page.askLineText}`);
  assert(page.copyButtonText === 'Copy' && page.copyButtonDisabled === false, 'Copy button missing');
  assert(page.offersAfterOwnCounter === 4 && page.suggestionAfterOwnCounter === '—', 'own counter state mismatch');
  assert(page.offersAfterUndo === 3 && page.suggestionAfterUndo === '$98,500', 'undo did not restore counter state');
  assert(page.hiddenLimits.goal === 'Hidden' && page.hiddenLimits.walk === 'Hidden' && page.hiddenLimits.pressed === 'true' && page.hiddenLimits.noLimitsInSrText === true, 'hide limits failed');
  assert(page.revealedLimits.goal.includes('$95,000') && page.revealedLimits.walk.includes('$85,000') && page.revealedLimits.pressed === 'false' && page.revealedLimits.goalVisible && page.revealedLimits.walkVisible, 'show limits failed');
  assert(page.saveStatus.startsWith('Saved at') && page.saveButtonLabel === 'Saved', 'save status mismatch');
  assert(page.savedListText.includes('Test Deal') && page.savedListHasOpen && page.savedListHasDelete, 'saved list missing');
  assert(page.offersAfterAutoSaveOffer === 4 && page.afterAutoSaveStatus.startsWith('Saved at'), 'autosave after saved offer failed');
  assert(page.tradePresent && page.tradeUsed && page.afterTradeAutoSaveStatus.startsWith('Saved at'), 'trade autosave failed');
  assert(page.afterUsedNoAsk, 'used ask item should no longer appear in lines');

  // Saved file checks: one encrypted file, no readable content, four offers and used trade.
  const dealsDir = path.join(userData, NAMES.DEALS_FOLDER);
  const files = fs.readdirSync(dealsDir).filter((name) => name.endsWith(NAMES.DEAL_EXTENSION));
  assert(files.length === 1, `expected 1 saved file, got ${files.length}`);
  const raw = fs.readFileSync(path.join(dealsDir, files[0]));
  for (const text of ['Test Deal', 'signing bonus', '84000', '84,000', '<img', '85000', '85,000']) {
    assert(raw.includes(Buffer.from(text, 'utf8')) === false, `saved file leaked ${text}`);
  }
  const list = dealStore.list();
  assert(list.ok && list.deals.length === 1 && list.deals[0].name === 'Test Deal' && !list.deals[0].damaged, 'list after save mismatch');
  const loaded = dealStore.load(list.deals[0].id);
  assert(loaded.ok, 'saved deal should load');
  assert(loaded.deal.offers.length === 4, `saved offers ${loaded.deal.offers.length}`);
  assert(loaded.deal.trades.length === 1 && loaded.deal.trades[0].used === true, 'used trade not saved');
  // 200% text zoom should not cause horizontal overflow.
  mainWin.webContents.setZoomFactor(2);
  await sleep(180);
  const layout = await exec(`(() => {
    const content = document.getElementById('content');
    return {
      innerWidth: window.innerWidth,
      docScroll: document.documentElement.scrollWidth,
      docClient: document.documentElement.clientWidth,
      contentScroll: content.scrollWidth,
      contentClient: content.clientWidth
    };
  })()`);
  assert(layout.docScroll <= layout.docClient + 2, `200% zoom horizontal overflow: ${JSON.stringify(layout)}`);
  assert(layout.contentScroll <= layout.contentClient + 2, `200% zoom content overflow: ${JSON.stringify(layout)}`);
  mainWin.webContents.setZoomFactor(1);
  // Navigation and new windows are blocked.
  const urlBefore = mainWin.webContents.getURL();
  const popup = await exec("window.open('https://example.com') === null");
  await sleep(120);
  assert(popup === true, 'window.open should return null');
  assert(BrowserWindow.getAllWindows().filter((w) => w !== mainWin && !w.isDestroyed()).length === 0, 'a new window was created');
  await exec("location.href = 'file:///C:/Windows/win.ini'; 'tried'").catch(() => null);
  await sleep(350);
  assert(mainWin.webContents.getURL() === urlBefore, 'navigation away from the app was not blocked');
  // ---- real-input checks (real mouse, wheel, key events) ----
  const real = new RealInput(mainWin);
  const scrollChecks = [];
  const setView = async (w, h, zoom) => {
    mainWin.setSize(w, h);
    await sleep(140);
    mainWin.webContents.setZoomFactor(zoom);
    await sleep(250);
    try { mainWin.webContents.focus(); } catch { /* ignore */ }
    await sleep(120);
  };
  const lastControlSnapshot = () => exec(`(() => {
    const setupVisible = !document.getElementById('setup-screen').hidden;
    const root = setupVisible ? document.getElementById('setup-screen') : document.getElementById('deal-screen');
    const content = document.getElementById('content');
    const els = Array.from(root.querySelectorAll('button,input,select,textarea')).filter((el) => !el.disabled && el.offsetParent !== null && !el.closest('[hidden]'));
    const items = els.map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.id || (el.textContent || '').trim().slice(0, 30) || el.tagName, top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    }).filter((x) => x.width > 0 && x.height > 0);
    items.sort((a, b) => b.bottom - a.bottom);
    return {
      screen: setupVisible ? 'setup' : 'deal',
      last: items[0] || null,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      appHeight: document.getElementById('app').getBoundingClientRect().height,
      scrollTop: content.scrollTop,
      scrollHeight: content.scrollHeight,
      clientHeight: content.clientHeight
    };
  })()`);
  const assertScrollEnd = async (label, w, h, zoom) => {
    await setView(w, h, zoom);
    await real.scrollContentToTop();
    await real.scrollContentToEnd();
    const snap = await lastControlSnapshot();
    assert(Math.abs(snap.appHeight - snap.innerHeight) <= 1.5, `${label}: app shell height ${snap.appHeight} != window ${snap.innerHeight}`);
    assert(snap.last, `${label}: no visible control found`);
    assert(snap.last.top >= -0.5 && snap.last.bottom <= snap.innerHeight + 0.5 && snap.last.left >= -0.5 && snap.last.right <= snap.innerWidth + 0.5,
      `${label}: last control clipped ${JSON.stringify(snap)}`);
    scrollChecks.push({
      label, requested: [w, h], zoom, inner: [snap.innerWidth, snap.innerHeight],
      appHeight: snap.appHeight, scrollTop: snap.scrollTop, scrollHeight: snap.scrollHeight,
      clientHeight: snap.clientHeight, lastControl: snap.last.id
    });
    return snap;
  };

  // Back to setup via the real New deal button (the saved deal is clean).
  await setView(440, 720, 1);
  await real.click('#btn-deal-menu');
  await sleep(80);
  await real.click('#btn-new-deal');
  await sleep(180);
  assert((await exec("document.getElementById('setup-screen').hidden === false")), 'New deal should show setup');
  for (let i = 0; i < 3; i += 1) {
    await real.click('#setup-trades-wrap .actions button');
    await sleep(70);
  }
  for (const cfg of [[440, 720, 1], [340, 420, 1], [440, 720, 2]]) {
    await assertScrollEnd(`setup-${cfg[0]}x${cfg[1]}-${cfg[2]}x`, cfg[0], cfg[1], cfg[2]);
  }

  // Start a fresh deal using real clicks and typing.
  await setView(440, 720, 1);
  await real.scrollContentToTop();
  await real.typeInto('#setup-goal', '95000');
  await real.typeInto('#setup-walkaway', '85000');
  await real.typeInto('#setup-opening', '102000');
  await real.click('#btn-start');
  await sleep(180);
  assert((await exec("document.getElementById('deal-screen').hidden === false")), 'Start deal should show the deal screen');
  const typeOffer = async (side, amount) => {
    await real.typeInto(side === 'they' ? '#input-they' : '#input-me', amount);
    await real.pressEnter();
    await real.pressEnter();
  };
  await typeOffer('they', '80000');
  await typeOffer('me', '102000');
  await typeOffer('they', '84000');
  // Esc cancels a preview with a real key event and no uncaught page error.
  await setView(440, 720, 1);
  const offersBeforeEsc = await exec("document.getElementById('offer-list').children.length");
  await real.typeInto('#input-they', '87000');
  await real.pressEnter();
  const escDebug = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(escDebug.hidden === false, `preview should show before Esc: ${JSON.stringify(escDebug)}`);
  await real.pressEscape();
  const afterEsc = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(afterEsc.hidden === true, 'Esc should hide the preview');
  assert(afterEsc.offers === offersBeforeEsc, 'Esc must not save the offer');
  await assertNoPageErrors('Esc preview cancel');

  // Held Enter must not preview and save at once; a fresh press is required.
  await real.clear('#input-they');
  const offersBeforeRepeat = await exec("document.getElementById('offer-list').children.length");
  await real.typeInto('#input-they', '88000');
  await real.pressEnter({ repeat: true });
  await real.pressEnter({ repeat: true });
  let stateRepeat = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(stateRepeat.hidden === true && stateRepeat.offers === offersBeforeRepeat, 'repeated Enter must not even preview');
  await real.pressEnter();
  stateRepeat = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(stateRepeat.hidden === false && stateRepeat.offers === offersBeforeRepeat, 'fresh Enter should preview without saving');
  await real.pressEnter({ repeat: true });
  await real.pressEnter({ repeat: true });
  await real.pressEnter({ repeat: true });
  stateRepeat = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(stateRepeat.hidden === false && stateRepeat.offers === offersBeforeRepeat, 'repeated Enter must not save after preview');
  await real.pressEnter();
  stateRepeat = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(stateRepeat.hidden === true && stateRepeat.offers === offersBeforeRepeat + 1, `a fresh Enter should save exactly once: ${JSON.stringify({ before: offersBeforeRepeat, stateRepeat, input: await exec("document.getElementById('input-they').value") })}`);
  await assertNoPageErrors('Enter repeat in number box');

  // Repeated Enter in the note box is ignored too.
  await real.typeInto('#input-me', '89000');
  await real.click('#btn-add-note-me');
  await sleep(60);
  await real.typeInto('#note-me', 'retry');
  await real.pressEnter({ repeat: true });
  await real.pressEnter({ repeat: true });
  let noteRepeat = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(noteRepeat.hidden === true && noteRepeat.offers === offersBeforeRepeat + 1, 'repeated Enter in note box must not preview');
  await real.pressEnter();
  noteRepeat = await exec("({ hidden: document.getElementById('shared-preview').hidden, offers: document.getElementById('offer-list').children.length })");
  assert(noteRepeat.hidden === false && noteRepeat.offers === offersBeforeRepeat + 1, 'fresh Enter in note box should preview');
  await real.pressEscape();
  await assertNoPageErrors('Enter repeat in note box');
  await setView(440, 720, 1);

  for (const cfg of [[440, 720, 1], [340, 420, 1], [440, 720, 2]]) {
    await assertScrollEnd(`deal-${cfg[0]}x${cfg[1]}-${cfg[2]}x`, cfg[0], cfg[1], cfg[2]);
  }
  const layoutChecks = await runLayout({ mainWin, exec, assert, guards });
  const warnings = await runWarnings({ mainWin, exec, assert, guards });
  const heldEnter = await runHeldEnter({ mainWin, exec, assert, guards });
  const savedCrash = await runSavedCrash({
    mainWin, exec, assert, guards,
    getProbeState: () => ({ crashLoads: proxyCrashLoads, quitDialog: proxyQuitDialog })
  });
  let crashedAfterSavedCrash = false;
  try {
    crashedAfterSavedCrash = typeof mainWin.webContents.isCrashed === 'function' && mainWin.webContents.isCrashed();
  } catch { crashedAfterSavedCrash = true; }
  if (!crashedAfterSavedCrash) await assertNoPageErrors('screen checks');

  const summary = {
    ok: true,
    appName: NAMES.APP_NAME,
    hiddenWindow: true,
    permissions,
    webRequestsHitServer: hits,
    downloadsWritten: 0,
    savedFileBytes: raw.length,
    savedOffers: loaded.deal.offers.length,
    zoom200: layout,
    scrollChecks,
    layoutChecks,
    warnings,
    heldEnter,
    savedCrash,
    checksPassed: checkCount
  };
  return summary;
}

const watchdog = setTimeout(() => {
  try { process.stderr.write('[probe] WATCHDOG TIMEOUT\n'); } catch { /* ignore */ }
  try { if (mainWin && !mainWin.isDestroyed()) mainWin.destroy(); } catch { /* ignore */ }
  app.exit(3);
}, 420000);

app.whenReady().then(async () => {
  let summary = null;
  let failure = null;
  try {
    summary = await run();
  } catch (error) {
    failure = error && error.stack ? error.stack : String(error);
    try { if (mainWin && !mainWin.isDestroyed()) { const pe = await mainWin.webContents.executeJavaScript('window.__probeErrors || []', true); if (pe && pe.length) failure += '\nPAGE ERRORS:\n' + pe.join('\n'); } } catch { /* ignore */ }
  }
  try { if (mainWin && !mainWin.isDestroyed()) mainWin.destroy(); } catch { /* ignore */ }
  try { if (server) server.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
  clearTimeout(watchdog);
  if (failure) {
    process.stderr.write(`${failure}\n`);
    app.exit(1);
  } else {
    process.stdout.write(`${JSON.stringify(summary)}\n`);
    app.exit(0);
  }
});
