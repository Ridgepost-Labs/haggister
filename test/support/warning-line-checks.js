'use strict';

const { RealInput, sleep } = require('./real-input');

module.exports = async function runWarnings({ mainWin, exec, assert, guards }) {
  const real = new RealInput(mainWin);
  const setView = async (w, h, zoom) => {
    mainWin.setSize(w, h);
    await sleep(120);
    mainWin.webContents.setZoomFactor(zoom);
    await sleep(220);
  };
  const previewText = () => exec("document.getElementById('shared-preview').textContent");
  const lineInfo = () => exec(`(() => ({
    kind: document.getElementById('line-kind').textContent,
    hidden: document.getElementById('line-kind').hidden,
    text: document.getElementById('line-text').textContent
  }))()`);
  const startDeal = async () => {
    await setView(440, 720, 1);
    await mainWin.loadURL(guards.appUrl);
    await sleep(400);
    await real.typeInto('#setup-goal', '1000');
    await real.typeInto('#setup-walkaway', '850');
    await real.typeInto('#setup-opening', '1200');
    await real.click('#btn-start');
    await sleep(120);
    assert((await exec("document.getElementById('deal-screen').hidden === false")), 'Warnings deal screen should open');
  };
  const saveOffer = async (side, value) => {
    await real.typeInto(`#input-${side}`, value);
    await real.pressEnter();
    await sleep(60);
    await real.pressEnter();
    await sleep(90);
  };

  await startDeal();
  // They 900, me 1000, they 950 → take-theirs state with both numbers distinct.
  await saveOffer('they', '900');
  await saveOffer('me', '1000');
  await saveOffer('they', '950');

  // Item 8: two offers from them and more ground than the current suggestion.
  await real.typeInto('#input-me', '980');
  await real.pressEnter();
  await sleep(80);
  let text = await previewText();
  assert(text.includes('You moved more than they did.'), `Warning moved-more warning missing: ${text}`);
  assert(!text.includes('Their current offer is already better for you than this.'),
    `Warnings item10 warning should not show for 980: ${text}`);
  await real.pressEscape();
  await sleep(70);
  await real.clear('#input-me');

  // Item 10: own typed offer worse than their current offer.
  await real.typeInto('#input-me', '900');
  await real.pressEnter();
  await sleep(80);
  text = await previewText();
  assert(text.includes('Their current offer is already better for you than this.'),
    `Warnings item10 warning missing: ${text}`);
  await real.pressEscape();
  await sleep(70);
  await real.clear('#input-me');

  // Item 9: save an own offer, then try improving and giving ground in a row.
  await real.typeInto('#input-me', '990');
  await real.pressEnter();
  await sleep(60);
  await real.pressEnter();
  await sleep(90);
  await real.typeInto('#input-me', '1000');
  await real.pressEnter();
  await sleep(80);
  text = await previewText();
  assert(!text.includes('You moved twice in a row.'), `Warning moved-twice kept warning on an improvement: ${text}`);
  await real.pressEscape();
  await sleep(70);
  await real.clear('#input-me');
  await real.typeInto('#input-me', '980');
  await real.pressEnter();
  await sleep(80);
  text = await previewText();
  assert(text.includes('You moved twice in a row.'), `Warning moved-twice warning missing on new ground: ${text}`);
  await real.pressEscape();
  await sleep(70);
  await real.clear('#input-me');

  // Item 11: their offer meeting the goal and their offer still past walk-away.
  await real.typeInto('#input-they', '1000');
  await real.pressEnter();
  await sleep(80);
  text = await previewText();
  assert(text.includes('Their offer meets your goal.'), `Warning wording goal wording missing: ${text}`);
  assert(!text.includes('Their offer is inside your limit.'), `Warning wording inside-limit wording still shown: ${text}`);
  await real.pressEscape();
  await sleep(70);
  await real.clear('#input-they');
  await real.typeInto('#input-they', '840');
  await real.pressEnter();
  await sleep(80);
  text = await previewText();
  assert(text.includes('Their offer is still past your walk-away number.'),
    `Warning wording past-walk-away wording missing: ${text}`);
  await real.pressEscape();
  await sleep(70);

  // Item 12: fresh take-theirs state; check Accept/Hold labels and numbers via real clicks.
  await startDeal();
  await saveOffer('they', '900');
  await saveOffer('me', '1000');
  await saveOffer('they', '950');
  let info = await lineInfo();
  assert(info.kind === 'Accept' && info.hidden === false, `Line label first label: ${JSON.stringify(info)}`);
  assert(info.text.includes('$950') && !info.text.includes('$1,000'), `Line label first text: ${JSON.stringify(info)}`);
  assert(!info.text.includes('Accept'), `Line label label inside copied text: ${JSON.stringify(info)}`);
  await real.click('#btn-next-line');
  await sleep(70);
  info = await lineInfo();
  assert(info.kind === 'Accept' && info.text.includes('$950') && !info.text.includes('$1,000'),
    `Line label second line: ${JSON.stringify(info)}`);
  await real.click('#btn-next-line');
  await sleep(70);
  info = await lineInfo();
  assert(info.kind === 'Hold' && info.hidden === false, `Line label hold label: ${JSON.stringify(info)}`);
  assert(info.text.includes('$1,000') && !info.text.includes('$950'), `Line label hold text: ${JSON.stringify(info)}`);
  assert(!info.text.includes('Hold'), `Line label label inside copied text: ${JSON.stringify(info)}`);
  await real.click('#btn-next-line');
  await sleep(70);
  info = await lineInfo();
  assert(info.kind === 'Accept', `Line label cycle should return to Accept: ${JSON.stringify(info)}`);

  return { warningsChecked: 5, lineLabels: ['Accept', 'Accept', 'Hold'] };
};
