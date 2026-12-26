'use strict';

const { RealInput, sleep } = require('./real-input');

module.exports = async function runSavedCrash({ mainWin, exec, assert, guards, getProbeState }) {
  let real = new RealInput(mainWin);
  const setView = async (w, h, zoom) => {
    mainWin.setSize(w, h);
    await sleep(120);
    mainWin.webContents.setZoomFactor(zoom);
    await sleep(220);
  };
  const waitFor = async (label, fn, timeout = 25000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        const value = await fn();
        if (value) return value;
      } catch { /* page is reloading */ }
      await sleep(180);
    }
    throw new Error(`Saved/crash timed out waiting for ${label}`);
  };
  const openDealFromList = async (id) => {
    await real.click(`#modal-root .deal-list-item[data-deal-id="${id}"] button.primary`);
    await sleep(350);
  };

  await setView(440, 720, 1);
  await mainWin.loadURL(guards.appUrl);
  await sleep(400);

  // Item 15/17 fixture: an old saved deal with an old offer, created with made-up numbers.
  const oldAt = new Date(2024, 0, 2, 15, 30, 0).getTime();
  const oldDeal = {
    id: 'g4-old-date',
    version: 1,
    name: 'Old date fixture',
    direction: 'higher',
    currency: '$',
    unit: '',
    goalCents: 100000,
    walkAwayCents: 80000,
    openingCents: 120000,
    trades: [],
    offers: [{ id: 'offer-1', side: 'they', cents: 90000, at: oldAt, note: '', warnings: [] }],
    createdAt: oldAt,
    updatedAt: oldAt,
    savedAt: oldAt
  };
  const saved = await exec(`window.desktopApi.saveDeal(${JSON.stringify(oldDeal)})`);
  assert(saved && saved.ok, `Saved/crash old deal fixture save failed: ${JSON.stringify(saved)}`);

  await real.click('#btn-open-deals-setup');
  await sleep(220);
  const oldRow = await exec(`(() => {
    const row = document.querySelector('#modal-root .deal-list-item[data-deal-id="g4-old-date"]');
    if (!row) return null;
    const open = row.querySelector('button.primary');
    return {
      text: row.textContent,
      timeText: (row.querySelector('.muted') || {}).textContent || '',
      openText: open ? open.textContent : '',
      openClass: open ? open.className : ''
    };
  })()`);
  assert(Boolean(oldRow), 'Saved/crash old saved deal should be listed');
  assert(oldRow.timeText.includes('2024'), `Saved/crash saved list should show the old date: ${JSON.stringify(oldRow)}`);
  assert(oldRow.openText === 'Open' && oldRow.openClass.includes('primary'),
    `Saved/crash h() should apply className to Open: ${JSON.stringify(oldRow)}`);

  await openDealFromList('g4-old-date');
  const oldLoaded = await exec(`(() => ({
    dealShown: document.getElementById('deal-screen').hidden === false,
    offerTime: (document.querySelector('.offer-time') || {}).textContent || '',
    saveStatus: document.getElementById('save-status').textContent || ''
  }))()`);
  assert(oldLoaded.dealShown, `Saved/crash old deal did not open: ${JSON.stringify(oldLoaded)}`);
  assert(oldLoaded.offerTime.includes('2024'), `Saved/crash old offer should show its date: ${JSON.stringify(oldLoaded)}`);
  assert(oldLoaded.saveStatus.includes('2024'), `Saved/crash old saved status should show its date: ${JSON.stringify(oldLoaded)}`);

  // Item 16: hiding limits must survive reopening a saved deal until changed.
  await real.click('#btn-hide-limits');
  await sleep(100);
  assert((await exec("document.getElementById('btn-hide-limits').textContent === 'Show my limits'")),
    'Saved/crash hide limits did not toggle');
  await real.click('#btn-deal-menu');
  await sleep(80);
  await real.pressEnter();
  await sleep(250);
  await openDealFromList('g4-old-date');
  const preserved = await exec(`(() => ({
    button: document.getElementById('btn-hide-limits').textContent,
    pressed: document.getElementById('btn-hide-limits').getAttribute('aria-pressed'),
    goalHidden: document.getElementById('marker-goal').hidden,
    goalLabel: document.getElementById('marker-goal').querySelector('.marker-label').textContent
  }))()`);
  assert(preserved.button === 'Show my limits' && preserved.pressed === 'true'
    && preserved.goalHidden === true && preserved.goalLabel === '',
    `Saved/crash saved-deal open reset hidden limits: ${JSON.stringify(preserved)}`);
  await real.click('#btn-hide-limits');
  await sleep(100);
  assert((await exec("document.getElementById('btn-hide-limits').textContent === 'Hide my limits'")),
    'Saved/crash limits should still be changeable after reopening');

  // Item 14: create an unsaved deal, crash once, then crash again within a minute.
  await real.click('#btn-deal-menu');
  await sleep(80);
  await real.keyPress('ArrowDown', 'ArrowDown', 40);
  await sleep(40);
  await real.keyPress('ArrowDown', 'ArrowDown', 40);
  await sleep(40);
  await real.pressEnter();
  await sleep(200);
  assert((await exec("document.getElementById('setup-screen').hidden === false")), 'Saved/crash new deal should show setup');
  await real.typeInto('#setup-goal', '1000');
  await real.typeInto('#setup-walkaway', '850');
  await real.typeInto('#setup-opening', '1200');
  await real.click('#btn-start');
  await sleep(150);
  await real.typeInto('#input-they', '900');
  await real.pressEnter();
  await sleep(70);
  await real.pressEnter();
  await sleep(180);
  const beforeCrash = await exec('window.desktopApi.getState()');
  assert(beforeCrash.hasUnsaved === true, `Saved/crash unsaved flag should be set: ${JSON.stringify(beforeCrash)}`);

  await mainWin.webContents.forcefullyCrashRenderer();
  const restart = await waitFor('first crash restart notice', async () => {
    const info = await exec(`(() => {
      const root = document.getElementById('modal-root');
      if (!root || root.hidden) return null;
      return {
        title: (document.getElementById('modal-title') || {}).textContent || '',
        body: root.textContent || '',
        setupShown: document.getElementById('setup-screen') !== null && document.getElementById('setup-screen').hidden === false
      };
    })()`);
    return info && info.body.includes('The window restarted. Offers that were not saved are gone.') ? info : null;
  });
  assert(restart.body.includes('The window restarted. Offers that were not saved are gone.'),
    `Saved/crash restart message text: ${JSON.stringify(restart)}`);
  assert(restart.setupShown, `Saved/crash restart should reset to setup: ${JSON.stringify(restart)}`);
  const afterCrash = await exec('window.desktopApi.getState()');
  assert(afterCrash.hasUnsaved === false, `Saved/crash crash must reset unsaved flag: ${JSON.stringify(afterCrash)}`);
  real = new RealInput(mainWin);
  await real.click('#modal-root .modal-actions button');
  await sleep(120);
  assert((await exec("document.getElementById('modal-root').hidden === true")), 'Saved/crash restart notice should close');

  const loadsBeforeSecond = getProbeState().crashLoads;
  assert(loadsBeforeSecond === 1, `Saved/crash first crash should reload exactly once: ${loadsBeforeSecond}`);
  await mainWin.webContents.forcefullyCrashRenderer();
  const standIn = await waitFor('second crash system dialog stand-in', async () => {
    const state = getProbeState();
    return state && state.quitDialog ? state : null;
  });
  const dialog = standIn.quitDialog;
  assert(Array.isArray(dialog.buttons) && dialog.buttons.length === 1 && dialog.buttons[0] === 'Quit',
    `Saved/crash second crash stand-in should have one Quit button: ${JSON.stringify(dialog)}`);
  assert(dialog.message.includes('crashed again'), `Saved/crash second crash dialog message: ${JSON.stringify(dialog)}`);
  await sleep(450);
  const afterSecond = getProbeState();
  assert(afterSecond.crashLoads === loadsBeforeSecond,
    `Saved/crash second crash must not reload the page: ${JSON.stringify(afterSecond)}`);

  return {
    oldDateShown: true,
    classNameApplied: true,
    hidePreserved: true,
    crashRestart: true,
    crashQuitDialog: true
  };
};
