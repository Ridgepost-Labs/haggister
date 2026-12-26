'use strict';

const { RealInput, sleep } = require('./real-input');

module.exports = async function runLayout({ mainWin, exec, assert, guards }) {
  const real = new RealInput(mainWin);
  const setView = async (w, h, zoom) => {
    mainWin.setSize(w, h);
    await sleep(120);
    mainWin.webContents.setZoomFactor(zoom);
    await sleep(220);
  };
  const activeId = () => exec("document.activeElement && (document.activeElement.id || document.activeElement.tagName)");
  const sendCommand = async (name) => {
    mainWin.webContents.send('app:event', { type: 'command', name });
    await sleep(110);
  };
  const rectOf = (selector) => exec(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height, innerWidth, innerHeight };
  })()`);
  const assertInside = async (label, selector) => {
    const r = await rectOf(selector);
    assert(Boolean(r), `Layout: ${label} missing`);
    assert(r.width > 0 && r.height > 0, `Layout: ${label} not rendered`);
    assert(r.top >= -0.6 && r.left >= -0.6 && r.bottom <= r.innerHeight + 0.6 && r.right <= r.innerWidth + 0.6,
      `Layout: ${label} is not fully visible: ${JSON.stringify(r)}`);
    return r;
  };
  const posOf = (id) => exec(`(() => {
    const el = document.getElementById(${JSON.stringify(id)});
    const m = /\\bpos-(\\d+)\\b/.exec(el.className);
    return m ? Number(m[1]) : null;
  })()`);
  const labelOverlaps = () => exec(`(() => {
    const labels = Array.from(document.querySelectorAll('#limit-track .marker-label'))
      .filter((el) => el.offsetParent !== null && el.textContent.trim());
    const rects = labels.map((el) => {
      const r = el.getBoundingClientRect();
      return { text: el.textContent, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    const overlaps = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1 && oy > 1) overlaps.push([a.text, b.text]);
      }
    }
    return { count: rects.length, overlaps, rects };
  })()`);
  // Fresh page at the required call-time size.
  await setView(440, 720, 1);
  await mainWin.loadURL(guards.appUrl);
  await sleep(400);
  await exec(`window.__probeErrors = [];
    window.addEventListener('error', (event) => { window.__probeErrors.push(String((event.error && event.error.stack) || event.message)); });
    window.addEventListener('unhandledrejection', (event) => { window.__probeErrors.push(String((event.reason && event.reason.message) || event.reason)); });
    true;`);

  assert((await exec("document.getElementById('setup-screen').hidden === false")), 'Layout fresh load should show setup');
  // Create the deal with real typing and clicks.
  await real.typeInto('#setup-goal', '95000');
  await real.typeInto('#setup-walkaway', '85000');
  await real.typeInto('#setup-opening', '102000');
  await real.click('#btn-start');
  await sleep(180);
  assert((await exec("document.getElementById('deal-screen').hidden === false")), 'Layout deal should start');
  assert((await exec("document.getElementById('content').scrollTop")) === 0, 'Layout top flow should not scroll at 440x720');

  const addOffer = async (side, amount) => {
    await real.typeInto(side === 'they' ? '#input-they' : '#input-me', amount);
    await real.pressEnter();
    await real.pressEnter();
    await sleep(60);
  };
  await addOffer('they', '90000');
  await addOffer('me', '96000');
  await addOffer('they', '91000');
  assert((await exec("document.getElementById('suggestion-number').textContent")) === '$95,500',
    'Layout setup offers should produce the 95,500 counter');
  // ---- Item 6: single limits line with four labeled markers ----
  const before = {
    goal: await posOf('marker-goal'),
    walk: await posOf('marker-walk'),
    theirs: await posOf('marker-theirs'),
    yours: await posOf('marker-yours')
  };
  assert(before.goal > before.walk, `Layout higher: goal should be right of walk-away (${JSON.stringify(before)})`);
  assert(before.yours > before.theirs, `Layout higher: better offer should be right (${JSON.stringify(before)})`);
  const shownLabels = await labelOverlaps();
  assert(shownLabels.count === 4 && shownLabels.overlaps.length === 0,
    `Layout limits labels overlap: ${JSON.stringify(shownLabels.overlaps)}`);
  assert((await exec("document.querySelectorAll('#limit-track .limit-line').length === 1 && document.querySelectorAll('#limits-section progress').length === 0")),
    'Layout limits should be one line, not four bars');
  const shownSr = await exec("document.getElementById('limits-sr-text').textContent");
  assert(shownSr.includes('Goal: $95,000') && shownSr.includes('Walk-away: $85,000')
    && shownSr.includes('Their last offer: $91,000') && shownSr.includes('Your last offer: $96,000'),
    `Layout limits screen-reader text: ${shownSr}`);

  await real.click('#btn-hide-limits');
  await sleep(80);
  assert((await exec("document.getElementById('marker-goal').hidden && document.getElementById('marker-walk').hidden")),
    'Layout hidden limits must hide goal and walk-away markers');
  assert((await exec("document.getElementById('marker-goal').querySelector('.marker-label').textContent === '' && document.getElementById('marker-walk').querySelector('.marker-label').textContent === ''")),
    'Layout hidden limits must clear marker labels');
  const hiddenSr = await exec("document.getElementById('limits-sr-text').textContent");
  assert(hiddenSr.startsWith('Limits hidden.') && !hiddenSr.includes('95,000') && !hiddenSr.includes('85,000')
    && hiddenSr.includes('Their last offer: $91,000') && hiddenSr.includes('Your last offer: $96,000'),
    `Layout hidden limits leaked into screen-reader text: ${hiddenSr}`);
  const hiddenPos = { theirs: await posOf('marker-theirs'), yours: await posOf('marker-yours') };
  assert(hiddenPos.theirs === 0 && hiddenPos.yours === 100,
    `Layout hidden scale should use offers only: ${JSON.stringify(hiddenPos)}`);
  assert(hiddenPos.theirs !== before.theirs, 'Layout hidden scale leaked the limits scale');
  const hiddenLabels = await labelOverlaps();
  assert(hiddenLabels.count === 2 && hiddenLabels.overlaps.length === 0,
    `Layout hidden label overlap: ${JSON.stringify(hiddenLabels)}`);

  await real.click('#btn-hide-limits');
  await sleep(80);
  assert((await posOf('marker-goal')) === before.goal && (await posOf('marker-walk')) === before.walk
    && (await posOf('marker-theirs')) === before.theirs && (await posOf('marker-yours')) === before.yours,
    'Layout showing limits should restore the full scale');
  assert((await exec("document.getElementById('content').scrollTop")) === 0,
    'Layout limits controls should still be reachable at 440x720 without scrolling');
  assert((await labelOverlaps()).overlaps.length === 0, 'Layout restored labels overlap');
  // ---- Item 5: compact call-time layout ----
  assert((await exec("document.getElementById('note-wrap-they').hidden && document.getElementById('note-wrap-me').hidden")),
    'Layout note boxes should be hidden before Add a note');
  await real.click('#btn-add-note-they');
  await sleep(70);
  assert((await exec("document.getElementById('note-wrap-they').hidden === false")), 'Layout Add a note should show the note box');
  assert((await exec("document.getElementById('note-wrap-me').hidden === true")), 'Layout other note box should stay hidden');
  assert((await activeId()) === 'note-they', 'Layout Add a note should focus the note box');
  await real.typeText('remember delivery');

  await real.typeInto('#input-they', '83000');
  await real.pressEnter();
  await sleep(90);
  assert((await exec("document.getElementById('shared-preview').hidden === false")), 'Layout shared preview should show');
  assert((await exec("document.querySelectorAll('.preview').length === 1")), 'Layout should have one shared preview');
  const previewTitle = await exec("document.querySelector('#shared-preview .preview-title').textContent");
  assert(previewTitle.includes('They offered') && previewTitle.includes('$83,000.00'),
    `Layout preview title: ${previewTitle}`);
  assert((await exec("Boolean(document.querySelector('#shared-preview .warning-icon'))")), 'Layout preview warning icon missing');
  assert((await exec("document.getElementById('shared-preview').textContent.includes('remember delivery')")),
    'Layout note should appear in the preview');
  assert((await exec("document.getElementById('offer-list').children.length")) === 3, 'Layout preview must not save');
  assert((await exec("document.getElementById('content').scrollTop")) === 0,
    'Layout preview should not push the top controls below the fold');

  const required = [
    ['their last offer', '#their-last'],
    ['your last offer', '#my-last'],
    ['suggestion number', '#suggestion-number'],
    ['suggestion message', '#suggestion-message'],
    ['line to say', '#line-text'],
    ['Next button', '#btn-next-line'],
    ['Copy button', '#btn-copy-line'],
    ['They offered box', '#input-they'],
    ['I offered box', '#input-me'],
    ['They preview/save button', '#btn-they'],
    ['My preview/save button', '#btn-me'],
    ['shared preview', '#shared-preview'],
    ['preview title', '#shared-preview .preview-title'],
    ['preview warning', '#shared-preview .warning-item'],
    ['Save this deal', '#btn-save-deal'],
    ['saved/not saved label', '#save-status'],
    ['Deal menu button', '#btn-deal-menu']
  ];
  for (const [label, selector] of required) await assertInside(label, selector);

  const layout = await exec(`(() => {
    const cards = Array.from(document.querySelectorAll('.numbers-row .card')).map((el) => el.getBoundingClientRect());
    const forms = [document.getElementById('form-they'), document.getElementById('form-me')].map((el) => el.getBoundingClientRect());
    const line = document.getElementById('lines-section').getBoundingClientRect();
    const entry = document.getElementById('entry-section').getBoundingClientRect();
    const preview = document.getElementById('shared-preview').getBoundingClientRect();
    const big = Array.from(document.querySelectorAll('.numbers-row .big-number')).map((el) => parseFloat(getComputedStyle(el).fontSize));
    return {
      cardTops: cards.map((r) => r.top),
      cardBottoms: cards.map((r) => r.bottom),
      formTops: forms.map((r) => r.top),
      formLefts: forms.map((r) => r.left),
      lineTop: line.top,
      entryTop: entry.top,
      previewTop: preview.top,
      bigSizes: big
    };
  })()`);
  assert(layout.cardTops.length === 3 && Math.max(...layout.cardTops) - Math.min(...layout.cardTops) <= 2,
    `Layout three numbers should be one row: ${JSON.stringify(layout.cardTops)}`);
  assert(layout.bigSizes[2] > layout.bigSizes[0] && layout.bigSizes[2] > layout.bigSizes[1],
    `Layout suggestion should stand out: ${JSON.stringify(layout.bigSizes)}`);
  const cardsBottom = Math.max(...layout.cardBottoms);
  assert(layout.lineTop >= cardsBottom - 1 && layout.lineTop - cardsBottom <= 20 && layout.lineTop < layout.entryTop,
    `Layout line should be directly under the numbers: ${JSON.stringify(layout)}`);
  assert(Math.abs(layout.formTops[0] - layout.formTops[1]) <= 2 && layout.formLefts[1] > layout.formLefts[0],
    `Layout entry boxes should sit side by side at 440px: ${JSON.stringify(layout)}`);
  assert(layout.previewTop >= Math.max(layout.formTops[0], layout.formTops[1]),
    'Layout shared preview should be under the two number boxes');
  // Esc closes the preview without saving.
  await real.pressEscape();
  await sleep(70);
  assert((await exec("document.getElementById('shared-preview').hidden === true")), 'Layout Esc should hide shared preview');
  assert((await exec("document.getElementById('offer-list').children.length")) === 3, 'Layout Esc must not save');
  // ---- Item 5: Deal menu works from the keyboard ----
  await real.click('#btn-deal-menu');
  await sleep(60);
  assert((await exec("document.getElementById('deal-menu').hidden === false")), 'Layout Deal menu should open');
  assert((await activeId()) === 'btn-open-deals', `Layout Deal menu should focus first item, got ${await activeId()}`);
  await real.pressEscape();
  await sleep(50);
  assert((await exec("document.getElementById('deal-menu').hidden === true")), 'Layout Esc should close Deal menu');
  assert((await activeId()) === 'btn-deal-menu', 'Layout Esc should return focus to Deal button');
  await real.pressEnter();
  await sleep(60);
  assert((await exec("document.getElementById('deal-menu').hidden === false")), 'Layout Enter should open Deal menu');
  assert((await activeId()) === 'btn-open-deals', 'Layout Enter should focus Saved deals');
  await real.keyPress('ArrowDown', 'ArrowDown', 40);
  await sleep(40);
  assert((await activeId()) === 'btn-edit-setup', 'Layout ArrowDown should move to Edit setup');
  await real.pressEnter();
  await sleep(100);
  assert((await exec("document.getElementById('setup-screen').hidden === false && document.getElementById('setup-title').textContent === 'Edit setup'")),
    'Layout keyboard menu should open Edit setup');
  // ---- Item 7: typing shortcut while setup is being edited ----
  const focusBeforeShortcut = await activeId();
  await sendCommand('focus-their');
  assert((await exec("document.getElementById('setup-screen').hidden === false")), 'Layout shortcut must stay in setup edit');
  const setupMsg = await exec("({ hidden: document.getElementById('setup-shortcut-message').hidden, text: document.getElementById('setup-shortcut-message').textContent, active: document.activeElement && document.activeElement.id, inSetup: document.getElementById('setup-screen').contains(document.activeElement) })");
  assert(setupMsg.hidden === false && setupMsg.text === 'Finish or cancel the setup changes first.',
    `Layout setup shortcut message: ${JSON.stringify(setupMsg)}`);
  assert(setupMsg.inSetup === true && setupMsg.active === focusBeforeShortcut,
    `Layout setup shortcut must not move focus: ${JSON.stringify({ before: focusBeforeShortcut, after: setupMsg })}`);

  await real.click('#btn-cancel-edit');
  await sleep(120);
  assert((await exec("document.getElementById('deal-screen').hidden === false")), 'Layout cancel edit should return to deal');
  assert((await exec("document.getElementById('setup-shortcut-message').hidden === true")), 'Layout setup message should clear on return');
  // ---- Item 7: typing shortcut focuses inputs on the deal screen ----
  await real.click('#input-me');
  assert((await activeId()) === 'input-me', 'Layout click input-me');
  await sendCommand('focus-their');
  assert((await activeId()) === 'input-they', 'Layout shortcut should focus They offered');
  await sendCommand('focus-mine');
  assert((await activeId()) === 'input-me', 'Layout shortcut should focus I offered');
  assert((await exec("document.getElementById('setup-shortcut-message').hidden === true")), 'Layout message hidden on deal screen');
  // ---- Item 7: typing shortcut with a dialog open keeps focus in the dialog ----
  await real.click('#btn-settings');
  await sleep(100);
  assert((await exec("Boolean(document.querySelector('#modal-root .modal'))")), 'Layout settings dialog should open');
  assert((await activeId()) === 'set-protection', 'Layout settings should focus its checkbox first');
  await real.pressTab();
  await real.pressTab();
  await sleep(50);
  assert((await activeId()) === 'shortcut-typeTheir', `Layout Tab should reach shortcut input, got ${await activeId()}`);
  await sendCommand('focus-mine');
  const dialogFocus = await exec("({ active: document.activeElement && document.activeElement.id, inDialog: document.querySelector('#modal-root .modal').contains(document.activeElement), dialogOpen: Boolean(document.querySelector('#modal-root .modal')) })");
  assert(dialogFocus.active === 'shortcut-typeTheir' && dialogFocus.inDialog === true && dialogFocus.dialogOpen === true,
    `Layout shortcut must leave focus in dialog: ${JSON.stringify(dialogFocus)}`);
  await real.pressEscape();
  await sleep(80);
  assert((await exec("document.querySelector('#modal-root .modal') === null")), 'Layout Esc should close dialog');
  // ---- Narrow layout may stack, and still fits horizontally ----
  await setView(340, 420, 1);
  await sleep(150);
  const narrow = await exec(`(() => {
    const a = document.getElementById('form-they').getBoundingClientRect();
    const b = document.getElementById('form-me').getBoundingClientRect();
    const c = document.getElementById('content');
    return { aTop: a.top, aBottom: a.bottom, bTop: b.top, docScroll: document.documentElement.scrollWidth, docClient: document.documentElement.clientWidth, contentScroll: c.scrollWidth, contentClient: c.clientWidth };
  })()`);
  assert(narrow.bTop >= narrow.aBottom - 1, `Layout narrow entry boxes should stack: ${JSON.stringify(narrow)}`);
  assert(narrow.docScroll <= narrow.docClient + 2 && narrow.contentScroll <= narrow.contentClient + 2,
    `Layout narrow horizontal overflow: ${JSON.stringify(narrow)}`);
  await setView(440, 720, 1);
  return {
    limitsShown: before,
    limitsHidden: hiddenPos,
    limitsLabels: shownLabels.count,
    requiredControls: required.length,
    layout,
    setupMessage: setupMsg.text
  };
};
