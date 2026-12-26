'use strict';

const { RealInput, sleep } = require('./real-input');

module.exports = async function runHeldEnter({ mainWin, exec, assert, guards }) {
  const real = new RealInput(mainWin);
  const setView = async (w, h, zoom) => {
    mainWin.setSize(w, h);
    await sleep(120);
    mainWin.webContents.setZoomFactor(zoom);
    await sleep(220);
  };
  const activeId = () => exec("document.activeElement && (document.activeElement.id || document.activeElement.tagName)");
  const offerCount = () => exec("document.getElementById('offer-list').children.length");

  await setView(440, 720, 1);
  await mainWin.loadURL(guards.appUrl);
  await sleep(400);
  await real.typeInto('#setup-goal', '1000');
  await real.typeInto('#setup-walkaway', '850');
  await real.typeInto('#setup-opening', '1200');
  await real.click('#btn-start');
  await sleep(150);

  const saveOffer = async (side, value) => {
    await real.typeInto(`#input-${side}`, value);
    await real.pressEnter();
    await sleep(70);
    await real.pressEnter();
    await sleep(110);
  };
  await saveOffer('they', '880');
  await saveOffer('me', '900');
  await saveOffer('they', '910');
  const before = await offerCount();
  assert(before === 3, `Held Enter expected three offers before Undo: ${before}`);

  // Reach Undo with real Tab keys, then hold Enter.
  await real.click('#input-they');
  let focused = false;
  for (let i = 0; i < 60; i += 1) {
    await real.pressTab();
    await sleep(25);
    if ((await activeId()) === 'btn-undo') {
      focused = true;
      break;
    }
  }
  assert(focused, 'Held Enter could not focus Undo with Tab');
  await real.pressEnter();
  await sleep(120);
  const afterFirst = await offerCount();
  assert(afterFirst === before - 1, `Held Enter first Enter on Undo should remove one offer: ${afterFirst}`);
  assert((await activeId()) === 'btn-undo', `Held Enter focus should remain on Undo: ${await activeId()}`);
  for (let i = 0; i < 4; i += 1) {
    await real.pressEnter({ repeat: true });
    await sleep(45);
  }
  await sleep(120);
  const afterHold = await offerCount();
  assert(afterHold === before - 1, `Held Enter held Enter on Undo must not remove more offers: ${afterHold}`);

  // Repeated Enter on a menu item must be ignored too.
  await real.click('#btn-deal-menu');
  await sleep(90);
  assert((await exec("document.getElementById('deal-menu').hidden === false")), 'Held Enter Deal menu should open');
  assert((await activeId()) === 'btn-open-deals', `Held Enter menu should focus Saved deals: ${await activeId()}`);
  await real.pressEnter({ repeat: true });
  await real.pressEnter({ repeat: true });
  await sleep(160);
  assert((await exec("document.getElementById('deal-menu').hidden === false")), 'Held Enter repeated Enter closed the menu');
  assert((await exec("document.querySelector('#modal-root .modal') === null")), 'Held Enter repeated Enter activated a menu item');
  await real.pressEscape();
  await sleep(70);
  assert((await offerCount()) === before - 1, 'Held Enter offers changed after held menu Enter');

  return { offersBefore: before, offersAfterHeldUndo: afterHold, menuRepeatIgnored: true };
};
