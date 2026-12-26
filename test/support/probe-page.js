(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const $ = (id) => document.getElementById(id);
  const setValue = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const waitFor = async (fn, timeout = 3500) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const value = fn();
      if (value) return value;
      await sleep(40);
    }
    throw new Error('Timed out waiting for UI state.');
  };
  const modalButton = (label) => {
    const modal = $('modal-root');
    if (!modal) return null;
    return Array.from(modal.querySelectorAll('button')).find((b) => b.textContent.trim() === label) || null;
  };
  const submitForm = (id) => $(id).requestSubmit();
  const getLines = async () => {
    const first = $('line-text').textContent;
    const lines = [first];
    for (let i = 0; i < 2; i += 1) {
      $('btn-next-line').click();
      await sleep(20);
      lines.push($('line-text').textContent);
    }
    $('btn-next-line').click();
    await sleep(20);
    return lines;
  };

  await waitFor(() => $('app-title').textContent.trim().length > 0);
  const out = { title: document.title };

  // Invalid setup must explain itself and not start.
  setValue($('setup-goal'), '90000');
  setValue($('setup-walkaway'), '95000');
  setValue($('setup-opening'), '102000');
  submitForm('setup-form');
  await sleep(40);
  out.invalidSetupError = $('err-goal').textContent;
  out.invalidSetupStayedOnSetup = $('deal-screen').hidden === true;

  // Valid setup plus one "I want to ask for" trade.
  setValue($('setup-goal'), '95000');
  setValue($('setup-walkaway'), '85000');
  setValue($('setup-opening'), '102000');
  const addTradeBtn = Array.from($('setup-trades-wrap').querySelectorAll('button')).find((b) => b.textContent.includes('Add a thing to trade'));
  addTradeBtn.click();
  await sleep(30);
  const tradeRow = $('setup-trades-wrap').querySelector('.trade-edit-row');
  setValue(tradeRow.querySelector('input[type="text"]'), 'signing bonus');
  const tradeKind = tradeRow.querySelector('select');
  tradeKind.value = 'ask';
  tradeKind.dispatchEvent(new Event('change', { bubbles: true }));
  submitForm('setup-form');
  await sleep(60);
  out.dealStarted = $('deal-screen').hidden === false;
  out.startSuggestion = $('suggestion-number').textContent;

  // They offered 80,000: first Enter previews, nothing saved.
  setValue($('input-they'), '80000');
  submitForm('form-they');
  await sleep(30);
  out.previewShown = $('shared-preview').hidden === false;
  out.previewText = $('shared-preview').textContent;
  out.offersBeforeSecondEnter = $('offer-list').children.length;
  submitForm('form-they');
  await sleep(50);
  out.offersAfterTheySaved = $('offer-list').children.length;
  out.suggestionAfterTheyFirst = $('suggestion-number').textContent;

  // Own offer with HTML in the note; preview first, then save.
  setValue($('input-me'), '102000');
  const htmlNote = '<img src=x onerror="window.__xss=1">';
  setValue($('note-me'), htmlNote);
  submitForm('form-me');
  await sleep(30);
  out.offersAfterOwnPreview = $('offer-list').children.length;
  submitForm('form-me');
  await sleep(50);
  out.offersAfterOwnSaved = $('offer-list').children.length;
  out.htmlNoteText = document.querySelector('.offer-note') ? document.querySelector('.offer-note').textContent : null;
  out.noteHasImgElement = Boolean($('offer-list').querySelector('img'));
  out.xssRan = Boolean(window.__xss);
  out.suggestionAfterOwn = $('suggestion-number').textContent;
  out.waitMessage = $('suggestion-message').textContent;

  // Their 84,000: preview warnings appear before it is saved.
  setValue($('input-they'), '84000');
  submitForm('form-they');
  await sleep(30);
  out.counterPreviewText = $('shared-preview').textContent;
  out.counterPreviewHasIcon = Boolean($('shared-preview').querySelector('.warning-icon'));
  out.offersDuringCounterPreview = $('offer-list').children.length;
  submitForm('form-they');
  await sleep(60);
  out.offersAfterCounterSaved = $('offer-list').children.length;
  out.counterSuggestion = $('suggestion-number').textContent;

  // Lines: three safe options, an ask-item line, copy.
  out.counterLines = await getLines();
  // Cycle to the ask line; the Copy button is present and enabled (not clicked
  // here so the test does not disturb the user's clipboard).
  $('btn-next-line').click();
  await sleep(20);
  out.askLineText = $('line-text').textContent;
  out.copyButtonText = $('btn-copy-line').textContent;
  out.copyButtonDisabled = $('btn-copy-line').disabled;

  // Own counter, then undo back to the counter state.
  setValue($('input-me'), '98500');
  submitForm('form-me');
  await sleep(20);
  submitForm('form-me');
  await sleep(60);
  out.offersAfterOwnCounter = $('offer-list').children.length;
  out.suggestionAfterOwnCounter = $('suggestion-number').textContent;
  $('btn-undo').click();
  await sleep(60);
  out.offersAfterUndo = $('offer-list').children.length;
  out.suggestionAfterUndo = $('suggestion-number').textContent;

  // Hide / show limits.
  $('btn-hide-limits').click();
  await sleep(20);
  out.hiddenLimits = {
    goal: $('marker-goal').hidden ? 'Hidden' : $('marker-goal').textContent,
    walk: $('marker-walk').hidden ? 'Hidden' : $('marker-walk').textContent,
    pressed: $('btn-hide-limits').getAttribute('aria-pressed'),
    noLimitsInSrText: !$('limits-sr-text').textContent.includes('95,000') && !$('limits-sr-text').textContent.includes('85,000')
  };
  $('btn-hide-limits').click();
  await sleep(20);
  out.revealedLimits = {
    goal: $('marker-goal').textContent,
    walk: $('marker-walk').textContent,
    pressed: $('btn-hide-limits').getAttribute('aria-pressed'),
    goalVisible: $('marker-goal').hidden === false,
    walkVisible: $('marker-walk').hidden === false
  };

  // Save this deal with a name.
  $('btn-save-deal').click();
  await waitFor(() => $('save-name'));
  setValue($('save-name'), 'Test Deal');
  modalButton('Save deal').click();
  await waitFor(() => $('save-status').textContent.startsWith('Saved at'));
  await waitFor(() => !$('modal-root').querySelector('.modal'));
  out.saveStatus = $('save-status').textContent;
  out.saveButtonLabel = $('btn-save-deal').textContent;

  // Saved deals list shows it with Open and Delete.
  $('btn-open-deals').click();
  await waitFor(() => $('modal-root').querySelector('.modal'));
  out.savedListText = $('modal-root').textContent;
  out.savedListHasOpen = Boolean(modalButton('Open'));
  out.savedListHasDelete = Boolean(modalButton('Delete'));
  modalButton('Close').click();
  await sleep(30);

  // Later change to a saved deal auto-saves.
  setValue($('input-they'), '87000');
  submitForm('form-they');
  await sleep(20);
  submitForm('form-they');
  await sleep(700);
  out.offersAfterAutoSaveOffer = $('offer-list').children.length;
  out.afterAutoSaveStatus = $('save-status').textContent;

  // Tick the ask trade as used; lines should no longer ask for it.
  const tradeCheck = $('trade-list').querySelector('input[type="checkbox"]');
  out.tradePresent = Boolean(tradeCheck);
  tradeCheck.click();
  await sleep(700);
  out.tradeUsed = tradeCheck.checked;
  out.afterTradeAutoSaveStatus = $('save-status').textContent;
  out.linesAfterTradeUsed = await getLines();

  out.linesNoWalkAway = out.counterLines.every((line) => !line.includes('85,000') && !line.includes('$85,000'));
  out.linesNoGoalWord = out.counterLines.every((line) => !/\bgoals?\b/i.test(line));
  out.counterLinesDistinct = new Set(out.counterLines).size === 3;
  out.askIncluded = out.counterLines.some((line) => line.includes('signing bonus'));
  out.afterUsedNoAsk = out.linesAfterTradeUsed.every((line) => !line.includes('signing bonus'));
  return out;
})()
