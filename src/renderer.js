'use strict';

const api = window.desktopApi;
const Haggister = window.Haggister;
const {
  parseNumberInput,
  formatMoney,
  formatPlainAmount,
  formatWhole,
  validateSetup,
  createDeal,
  updateSetup,
  setupChangeNeedsConfirmation,
  addOffer,
  undoLastOffer,
  toggleTrade,
  hasUnsavedOffers,
  cleanName,
  MAX_TRADES,
  computeResult,
  lastOfferBy,
  generateLines,
  generateLineOptions,
  lineForCopy,
  buildLimitView,
  formatWhen,
  OfferEntries
} = Haggister;

const $ = (id) => document.getElementById(id);

const els = {
  appTitle: $('app-title'),
  btnHide: $('btn-hide'),
  btnSettings: $('btn-settings'),
  btnAbout: $('btn-about'),
  shortcutAlert: $('shortcut-alert'),
  setupShortcutMessage: $('setup-shortcut-message'),
  setupScreen: $('setup-screen'),
  setupTitle: $('setup-title'),
  setupForm: $('setup-form'),
  setupCurrency: $('setup-currency'),
  setupUnit: $('setup-unit'),
  setupGoal: $('setup-goal'),
  setupWalkaway: $('setup-walkaway'),
  setupOpening: $('setup-opening'),
  setupGeneralError: $('setup-general-error'),
  errDirection: $('err-direction'),
  errCurrency: $('err-currency'),
  errUnit: $('err-unit'),
  errGoal: $('err-goal'),
  errWalkaway: $('err-walkaway'),
  errOpening: $('err-opening'),
  btnStart: $('btn-start'),
  btnCancelEdit: $('btn-cancel-edit'),
  btnOpenDealsSetup: $('btn-open-deals-setup'),
  setupTradesWrap: $('setup-trades-wrap'),
  dealScreen: $('deal-screen'),
  saveError: $('save-error'),
  saveStatus: $('save-status'),
  dealNameLabel: $('deal-name-label'),
  btnSaveDeal: $('btn-save-deal'),
  btnDealMenu: $('btn-deal-menu'),
  dealMenu: $('deal-menu'),
  btnOpenDeals: $('btn-open-deals'),
  btnEditSetup: $('btn-edit-setup'),
  btnNewDeal: $('btn-new-deal'),
  theirLast: $('their-last'),
  myLast: $('my-last'),
  suggestionNumber: $('suggestion-number'),
  suggestionMessage: $('suggestion-message'),
  unitTheir: $('unit-their'),
  unitMine: $('unit-mine'),
  unitSuggest: $('unit-suggest'),
  btnHideLimits: $('btn-hide-limits'),
  limitTrack: $('limit-track'),
  limitsSrText: $('limits-sr-text'),
  markerGoal: $('marker-goal'),
  markerWalk: $('marker-walk'),
  markerTheirs: $('marker-theirs'),
  markerYours: $('marker-yours'),
  formThey: $('form-they'),
  formMe: $('form-me'),
  inputThey: $('input-they'),
  inputMe: $('input-me'),
  noteThey: $('note-they'),
  noteMe: $('note-me'),
  btnThey: $('btn-they'),
  btnMe: $('btn-me'),
  btnAddNoteThey: $('btn-add-note-they'),
  btnAddNoteMe: $('btn-add-note-me'),
  noteWrapThey: $('note-wrap-they'),
  noteWrapMe: $('note-wrap-me'),
  sharedPreview: $('shared-preview'),
  btnUndo: $('btn-undo'),
  historyEmpty: $('history-empty'),
  offerList: $('offer-list'),
  linesSection: $('lines-section'),
  lineCounter: $('line-counter'),
  lineText: $('line-text'),
  lineKind: $('line-kind'),
  lineKind: $('line-kind'),
  btnNextLine: $('btn-next-line'),
  btnCopyLine: $('btn-copy-line'),
  copyStatus: $('copy-status'),
  tradesSection: $('trades-section'),
  tradeList: $('trade-list'),
  modalRoot: $('modal-root'),
  srStatus: $('sr-status')
};

const state = {
  deal: null,
  editingSetup: false,
  hideLimits: false,
  settings: {
    contentProtection: true,
    shortcuts: {
      toggleOverlay: 'Ctrl+Alt+F5',
      typeTheir: 'Ctrl+Alt+F6',
      typeMine: 'Ctrl+Alt+F7',
      hideNow: 'Ctrl+Alt+F8'
    }
  },
  shortcuts: {},
  names: {
    appName: '',
    shortNotice: '',
    publisher: '',
    contact: '',
    website: '',
    license: '',
    version: ''
  },
  activeSide: 'they',
  previewSide: 'they',
  modal: null,
  result: null,
  setupTrades: [],
  tradeSeq: 0,
  lines: [],
  lineOptions: [],
  linesKey: '',
  lineIndex: 0,
  saving: false,
  saveError: '',
  dealRevision: 0,
  copyTimer: null
};

const entries = new OfferEntries();

const SIDE_TEXT = { they: 'They offered', me: 'You offered' };
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const SHORTCUT_ROWS = [
  ['toggleOverlay', 'Show / hide overlay'],
  ['typeTheir', 'Type their offer'],
  ['typeMine', 'Type my offer'],
  ['hideNow', 'Hide at once']
];

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class' || key === 'className') el.className = String(value || '');
      else if (key === 'text') el.textContent = value;
      else if (key === 'on' && value && typeof value === 'object') {
        for (const [evt, fn] of Object.entries(value)) el.addEventListener(evt, fn);
      } else if (key === 'dataset' && value && typeof value === 'object') {
        Object.assign(el.dataset, value);
      } else if (value === true) {
        el.setAttribute(key, '');
      } else if (value !== false && value !== null && value !== undefined) {
        el.setAttribute(key, String(value));
      }
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

function announce(message) {
  if (!els.srStatus) return;
  els.srStatus.textContent = '';
  window.setTimeout(() => { els.srStatus.textContent = message; }, 30);
}

function currency() {
  return (state.deal && state.deal.currency) || '$';
}

function money(cents, alwaysCents = false) {
  return formatMoney(cents, { currency: currency(), alwaysCents });
}

function previewMoney(cents) {
  return formatMoney(cents, {
    currency: currency(),
    unit: state.deal ? state.deal.unit : '',
    includeUnit: true,
    alwaysCents: true
  });
}

function formatTime(at) {
  return formatWhen(at, Date.now());
}

function renderShortcutAlert() {
  const failed = Object.values(state.shortcuts || {}).filter((item) => item && !item.registered);
  if (failed.length) {
    els.shortcutAlert.hidden = false;
    els.shortcutAlert.textContent = 'One or more shortcuts are not active. Open Settings to see why.';
  } else {
    els.shortcutAlert.hidden = true;
    els.shortcutAlert.textContent = '';
  }
}

// ---------- Modal ----------

function closeModal(restoreFocus = true) {
  const prev = state.modal ? state.modal.previousFocus : null;
  state.modal = null;
  els.modalRoot.hidden = true;
  els.modalRoot.replaceChildren();
  if (restoreFocus && prev && prev.isConnected && typeof prev.focus === 'function') {
    prev.focus();
  }
}

function cancelModal() {
  const cancel = state.modal && state.modal.cancel;
  if (cancel) cancel();
}

function trapModalFocus(event) {
  if (!state.modal) return;
  const dialog = state.modal.dialog;
  const items = Array.from(dialog.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);
  if (!items.length) {
    event.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !dialog.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last || !dialog.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

function openModal(options) {
  const previousFocus = document.activeElement;
  const dialog = h('div', {
    class: 'modal',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'modal-title'
  });
  const heading = h('h2', { id: 'modal-title', text: options.title || '' });
  const body = h('div', { class: 'modal-body' });
  for (const node of options.nodes || []) body.append(node);
  const actions = h('div', { class: 'modal-actions' });
  const buttonMap = {};
  for (const spec of options.buttons || []) {
    const btn = h('button', { type: 'button', class: spec.className || '', text: spec.label });
    btn.addEventListener('click', async () => {
      if (spec.close !== false) closeModal();
      if (typeof spec.onClick === 'function') await spec.onClick();
    });
    if (typeof spec.ref === 'function') spec.ref(btn);
    if (spec.key) buttonMap[spec.key] = btn;
    actions.append(btn);
  }
  dialog.append(heading, body, actions);
  els.modalRoot.hidden = false;
  els.modalRoot.replaceChildren(dialog);
  state.modal = {
    dialog,
    previousFocus,
    cancel: () => {
      if (options.dismissible === false) return;
      closeModal();
      if (typeof options.onCancel === 'function') options.onCancel();
    }
  };
  const target = dialog.querySelector('[data-autofocus]')
    || buttonMap.cancel
    || dialog.querySelector(FOCUSABLE);
  if (target) target.focus();
}

// ---------- Setup ----------

function clearSetupErrors() {
  for (const el of [els.errDirection, els.errCurrency, els.errUnit, els.errGoal, els.errWalkaway, els.errOpening]) {
    el.textContent = '';
  }
  els.setupGeneralError.textContent = '';
  els.setupGeneralError.hidden = true;
}

function setupRadios() {
  return Array.from(els.setupForm.querySelectorAll('input[name="direction"]'));
}

function fillSetupForm(deal) {
  clearSetupErrors();
  const direction = deal ? deal.direction : 'higher';
  const editing = Boolean(deal && state.editingSetup);
  for (const radio of setupRadios()) {
    radio.checked = radio.value === direction;
    radio.disabled = editing;
  }
  els.setupCurrency.value = deal ? deal.currency : '$';
  els.setupUnit.value = deal ? deal.unit : '';
  els.setupGoal.value = deal ? formatPlainAmount(deal.goalCents) : '';
  els.setupWalkaway.value = deal ? formatPlainAmount(deal.walkAwayCents) : '';
  els.setupOpening.value = deal && deal.openingCents !== null ? formatPlainAmount(deal.openingCents) : '';
  els.setupTitle.textContent = editing ? 'Edit setup' : 'Set up the deal';
  els.btnStart.textContent = editing ? 'Update deal' : 'Start deal';
  els.btnCancelEdit.hidden = !editing;
  state.setupTrades = deal ? deal.trades.map((item) => ({ ...item })) : [];
  state.tradeSeq = state.setupTrades.length;
  renderSetupTrades();
}

function renderSetupTrades() {
  const wrap = els.setupTradesWrap;
  wrap.hidden = false;
  wrap.replaceChildren();
  wrap.append(h('div', { class: 'section-head' },
    h('h3', { text: 'Things to trade' }),
    h('p', { class: 'hint', text: 'Up to eight. Each is something you can offer or something you want to ask for. Tick it when used.' })
  ));
  const list = h('div', { class: 'trade-edit-list' });
  state.setupTrades.forEach((trade, index) => {
    const nameInput = h('input', {
      type: 'text',
      maxlength: '60',
      'aria-label': `Thing to trade ${index + 1} name`,
      placeholder: 'e.g. start date, delivery, an extra'
    });
    nameInput.value = trade.name || '';
    nameInput.addEventListener('input', () => { trade.name = nameInput.value; });

    const kindSelect = h('select', { 'aria-label': `Thing to trade ${index + 1} direction` });
    kindSelect.append(
      h('option', { value: 'offer', text: 'I can offer' }),
      h('option', { value: 'ask', text: 'I want to ask for' })
    );
    kindSelect.value = trade.kind || 'offer';
    kindSelect.addEventListener('change', () => { trade.kind = kindSelect.value; });

    const usedCheck = h('input', { type: 'checkbox' });
    usedCheck.checked = Boolean(trade.used);
    usedCheck.addEventListener('change', () => { trade.used = usedCheck.checked; });

    const removeBtn = h('button', { type: 'button', text: 'Remove' });
    removeBtn.addEventListener('click', () => {
      state.setupTrades = state.setupTrades.filter((item) => item.id !== trade.id);
      renderSetupTrades();
    });

    list.append(h('div', { class: 'trade-edit-row' },
      nameInput,
      kindSelect,
      h('label', { class: 'trade-used' }, usedCheck, ' Used'),
      removeBtn
    ));
  });
  wrap.append(list);
  const addBtn = h('button', { type: 'button', text: 'Add a thing to trade' });
  addBtn.disabled = state.setupTrades.length >= MAX_TRADES;
  addBtn.addEventListener('click', () => {
    if (state.setupTrades.length >= MAX_TRADES) return;
    state.tradeSeq += 1;
    state.setupTrades.push({
      id: `trade-${Date.now()}-${state.tradeSeq}`,
      name: '',
      kind: 'offer',
      used: false
    });
    renderSetupTrades();
    const inputs = wrap.querySelectorAll('.trade-edit-row input[type="text"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });
  wrap.append(h('div', { class: 'actions' }, addBtn));
}

function clearSetupShortcutMessage() {
  els.setupShortcutMessage.hidden = true;
  els.setupShortcutMessage.textContent = '';
}

function showSetupShortcutMessage() {
  els.setupShortcutMessage.hidden = false;
  els.setupShortcutMessage.textContent = 'Finish or cancel the setup changes first.';
  announce('Finish or cancel the setup changes first.');
}

function showSetupScreen() {
  clearSetupShortcutMessage();
  els.setupScreen.hidden = false;
  els.dealScreen.hidden = true;
}

function showDealScreen() {
  clearSetupShortcutMessage();
  closeDealMenu(false);
  els.setupScreen.hidden = true;
  els.dealScreen.hidden = false;
}

function mergeErrors(target, extra) {
  for (const [key, message] of Object.entries(extra || {})) {
    if (!target[key]) target[key] = message;
  }
  return target;
}

function collectSetup() {
  const errors = {};
  const checked = els.setupForm.querySelector('input[name="direction"]:checked');
  const direction = checked ? checked.value : '';
  const currencySign = els.setupCurrency.value.trim() || '$';
  const unit = els.setupUnit.value.trim();

  const goal = parseNumberInput(els.setupGoal.value, { currencySign });
  if (!goal.ok) errors.goal = goal.error;
  const walkAway = parseNumberInput(els.setupWalkaway.value, { currencySign });
  if (!walkAway.ok) errors.walkAway = walkAway.error;
  let openingCents = null;
  if (els.setupOpening.value.trim()) {
    const opening = parseNumberInput(els.setupOpening.value, { currencySign });
    if (!opening.ok) errors.opening = opening.error;
    else openingCents = opening.cents;
  }

  const input = {
    direction,
    currency: currencySign,
    unit,
    goalCents: goal.ok ? goal.cents : null,
    walkAwayCents: walkAway.ok ? walkAway.cents : null,
    openingCents,
    trades: state.setupTrades.map((item) => ({ ...item }))
  };
  const validated = validateSetup(input);
  mergeErrors(errors, validated.errors || {});
  if (Object.keys(errors).length) return { errors };
  return { setup: validated.setup };
}

function showSetupErrors(errors) {
  clearSetupErrors();
  const errorEls = {
    direction: els.errDirection,
    currency: els.errCurrency,
    unit: els.errUnit,
    goal: els.errGoal,
    walkAway: els.errWalkaway,
    opening: els.errOpening,
    trades: els.setupGeneralError
  };
  for (const [key, message] of Object.entries(errors)) {
    const el = errorEls[key];
    if (!el) continue;
    el.textContent = message;
    if (el === els.setupGeneralError) el.hidden = false;
  }
  const focusMap = {
    direction: setupRadios()[0],
    currency: els.setupCurrency,
    unit: els.setupUnit,
    goal: els.setupGoal,
    walkAway: els.setupWalkaway,
    opening: els.setupOpening,
    trades: els.setupGoal
  };
  const firstKey = Object.keys(errors)[0];
  const target = focusMap[firstKey];
  if (target && typeof target.focus === 'function') target.focus();
}

function openSetupForEdit() {
  if (!state.deal) return;
  state.editingSetup = true;
  fillSetupForm(state.deal);
  showSetupScreen();
  els.setupGoal.focus();
}

function cancelEditSetup() {
  state.editingSetup = false;
  showDealScreen();
  renderDeal();
}

function applySetupUpdate(setup) {
  const result = updateSetup(state.deal, setup, Date.now());
  if (!result.ok) {
    showSetupErrors(result.errors || { general: result.error });
    return;
  }
  state.deal = result.deal;
  state.dealRevision += 1;
  state.editingSetup = false;
  entries.cancel('they');
  entries.cancel('me');
  showDealScreen();
  renderDeal();
  afterDealChanged();
  announce('Setup updated.');
}

function openWalkAwayConfirm(change, setup) {
  const oldText = formatMoney(change.oldCents, { currency: setup.currency });
  const newText = formatMoney(change.newCents, { currency: setup.currency });
  openModal({
    title: 'Change your walk-away number?',
    nodes: [
      h('p', { text: 'Changing your walk-away number to a worse one gives up room.' }),
      h('p', { text: `Old walk-away number: ${oldText}` }),
      h('p', { text: `New walk-away number: ${newText}` }),
      h('p', { text: 'Continue?' })
    ],
    buttons: [
      { key: 'cancel', label: 'Cancel' },
      { key: 'confirm', label: 'Change walk-away', className: 'danger', onClick: () => applySetupUpdate(setup) }
    ],
    onCancel: () => {
      if (document.activeElement === document.body) els.setupWalkaway.focus();
    }
  });
}

function startNewDeal(focus = true) {
  state.deal = null;
  state.editingSetup = false;
  state.result = null;
  state.activeSide = 'they';
  state.setupTrades = [];
  state.lines = [];
  state.lineOptions = [];
  state.linesKey = '';
  state.lineIndex = 0;
  state.saving = false;
  state.saveError = '';
  state.dealRevision += 1;
  entries.resetAll();
  clearEntryInputs('they');
  clearEntryInputs('me');
  if (api) api.setUnsaved(false).catch(() => {});
  fillSetupForm(null);
  showSetupScreen();
  renderLinesAndTrades();
  if (focus) els.setupGoal.focus();
}

function requestNewDeal() {
  if (state.deal && hasUnsavedOffers(state.deal)) {
    openModal({
      title: 'Start a new deal?',
      nodes: [
        h('p', { text: 'You have offers that are not saved.' }),
        h('p', { text: 'Choose Cancel and save this deal first, or start a new deal without saving.' })
      ],
      buttons: [
        { key: 'cancel', label: 'Cancel' },
        { key: 'confirm', label: 'Start new deal', className: 'danger', onClick: () => startNewDeal() }
      ]
    });
    return;
  }
  startNewDeal();
}

function handleSetupSubmit(event) {
  event.preventDefault();
  const collected = collectSetup();
  if (collected.errors) {
    showSetupErrors(collected.errors);
    return;
  }
  const setup = collected.setup;
  if (state.editingSetup && state.deal) {
    const change = setupChangeNeedsConfirmation(state.deal, setup);
    if (change.required) {
      openWalkAwayConfirm(change, setup);
      return;
    }
    applySetupUpdate(setup);
    return;
  }
  const created = createDeal(setup, { now: Date.now() });
  if (!created.ok) {
    showSetupErrors(created.errors || { general: created.error });
    return;
  }
  state.deal = created.deal;
  state.dealRevision += 1;
  state.editingSetup = false;
  entries.resetAll();
  clearEntryInputs('they');
  clearEntryInputs('me');
  showDealScreen();
  renderDeal();
  if (state.deal.trades.length) announce('Deal started.');
  els.inputThey.focus();
}

// ---------- Deal rendering ----------

function renderDeal() {
  if (!state.deal) {
    renderLinesAndTrades();
    return;
  }
  const deal = state.deal;
  const result = computeResult(deal);
  state.result = result;

  const theirOffer = lastOfferBy(deal.offers, 'they');
  const myOffer = lastOfferBy(deal.offers, 'me');
  els.theirLast.textContent = theirOffer ? money(theirOffer.cents) : '—';
  els.myLast.textContent = myOffer ? money(myOffer.cents) : '—';
  els.suggestionNumber.textContent = result.number !== null ? money(result.number) : '—';
  els.suggestionMessage.textContent = result.message;
  els.unitTheir.textContent = deal.unit;
  els.unitMine.textContent = deal.unit;
  els.unitSuggest.textContent = deal.unit;

  renderLimits(deal, result);
  renderEntry('they');
  renderEntry('me');
  renderSharedPreview();
  renderOffers();
  els.btnUndo.disabled = deal.offers.length === 0;
  els.btnUndo.setAttribute('aria-disabled', deal.offers.length === 0 ? 'true' : 'false');

  renderLinesAndTrades();
  renderSaveState();
  if (api) api.setUnsaved(hasUnsavedOffers(deal)).catch(() => {});
}

function markerEl(kind) {
  if (kind === 'goal') return els.markerGoal;
  if (kind === 'walk') return els.markerWalk;
  if (kind === 'theirs') return els.markerTheirs;
  return els.markerYours;
}

function layoutLimitLabels(view) {
  const track = els.limitTrack;
  const trackWidth = track.clientWidth || 300;
  const visibleKinds = ['goal', 'walk', 'theirs', 'yours'].filter((kind) => view.markers[kind].visible);
  if (!visibleKinds.length) {
    track.className = 'limit-track lanes-1';
    return;
  }
  const items = visibleKinds.map((kind) => {
    const el = markerEl(kind);
    const label = el.querySelector('.marker-label');
    return {
      kind,
      el,
      center: (view.markers[kind].pos / 100) * trackWidth,
      width: label.offsetWidth || 84
    };
  });
  items.sort((a, b) => a.center - b.center);
  const lanes = [[], [], [], []];
  let maxLane = 0;
  for (const item of items) {
    let edgeStart = false;
    let edgeEnd = false;
    let start = item.center - item.width / 2;
    let end = item.center + item.width / 2;
    if (start < 0) {
      edgeStart = true;
      start = item.center;
      end = start + item.width;
    }
    if (end > trackWidth) {
      edgeEnd = true;
      end = item.center;
      start = end - item.width;
    }
    if (start < 0 && end > trackWidth) {
      start = Math.max(0, (trackWidth - item.width) / 2);
      end = start + item.width;
    }
    let lane = 0;
    while (lane < lanes.length) {
      const clash = lanes[lane].some((slot) => !(end + 5 <= slot.start || start - 5 >= slot.end));
      if (!clash) break;
      lane += 1;
    }
    if (lane >= lanes.length) lane = lanes.length - 1;
    lanes[lane].push({ start, end });
    maxLane = Math.max(maxLane, lane);
    item.el.classList.add(`lane-${lane}`);
    if (edgeStart) item.el.classList.add('edge-start');
    if (edgeEnd) item.el.classList.add('edge-end');
  }
  track.className = `limit-track lanes-${maxLane + 1}`;
}

function renderLimits(deal, result) {
  const view = buildLimitView({
    direction: deal.direction,
    goalCents: deal.goalCents,
    walkAwayCents: deal.walkAwayCents,
    theirLast: result.theirLast,
    yourLast: result.yourLast,
    currency: deal.currency,
    hideLimits: state.hideLimits
  });
  state.limitView = view;
  for (const kind of ['goal', 'walk', 'theirs', 'yours']) {
    const el = markerEl(kind);
    const marker = view.markers[kind];
    const label = el.querySelector('.marker-label');
    el.hidden = !marker.visible;
    label.textContent = marker.visible ? marker.label : '';
    el.className = `limit-marker ${kind} lane-0 ${marker.visible ? 'pos-' + Math.round(marker.pos) : 'pos-0'}`;
  }
  els.limitsSrText.textContent = view.srText;
  els.btnHideLimits.textContent = state.hideLimits ? 'Show my limits' : 'Hide my limits';
  els.btnHideLimits.setAttribute('aria-pressed', state.hideLimits ? 'true' : 'false');
  layoutLimitLabels(view);
}

function renderEntry(side) {
  const field = entries.get(side);
  const button = side === 'they' ? els.btnThey : els.btnMe;
  if (field.preview) {
    button.textContent = field.preview.pastWalkAway ? 'Review and save' : 'Save offer';
  } else {
    button.textContent = 'Preview offer';
  }
}

function renderSharedPreview() {
  const previewEl = els.sharedPreview;
  previewEl.replaceChildren();
  if (!state.deal) {
    previewEl.hidden = true;
    return;
  }
  let side = state.previewSide || state.activeSide || 'they';
  let field = entries.get(side);
  if (!field.preview && !field.error) {
    const other = side === 'they' ? 'me' : 'they';
    const otherField = entries.get(other);
    if (otherField.preview || otherField.error) {
      side = other;
      field = otherField;
    }
  }
  if (!field.preview && !field.error) {
    previewEl.hidden = true;
    return;
  }
  previewEl.hidden = false;
  if (field.error) {
    previewEl.append(h('p', { class: 'preview-title', text: `Preview: ${SIDE_TEXT[side]} — that number cannot be used` }));
    previewEl.append(h('p', { class: 'field-error', role: 'alert', text: field.error }));
    return;
  }
  const preview = field.preview;
  previewEl.append(h('p', {
    class: 'preview-title',
    text: `Preview: ${SIDE_TEXT[side]} ${previewMoney(preview.cents)}`
  }));
  if (preview.note) {
    previewEl.append(h('p', { class: 'muted', text: `Note: ${preview.note}` }));
  }
  if (preview.warnings.length) {
    const list = h('ul', { class: 'warning-list' });
    for (const warning of preview.warnings) {
      list.append(h('li', { class: 'warning-item' },
        h('span', { class: 'warning-icon', 'aria-hidden': 'true', text: '⚠' }),
        h('span', { text: warning })
      ));
    }
    previewEl.append(list);
  }
  if (preview.distanceNote) {
    previewEl.append(h('p', { class: 'warning-item' },
      h('span', { class: 'warning-icon', 'aria-hidden': 'true', text: '⚠' }),
      h('span', { text: preview.distanceNote })
    ));
  }
  if (preview.pastWalkAway) {
    previewEl.append(h('p', { text: 'Saving this needs a separate confirmation because it is past your walk-away number.' }));
  }
  previewEl.append(h('p', {
    class: 'hint',
    text: preview.pastWalkAway
      ? 'Press Enter again to review and confirm, or Esc to cancel.'
      : 'Press Enter again to save, or Esc to cancel.'
  }));
  const cancelBtn = h('button', { type: 'button', text: 'Cancel preview' });
  cancelBtn.addEventListener('click', () => cancelPreview(side));
  previewEl.append(h('div', { class: 'actions' }, cancelBtn));
}

function renderOffers() {
  const offers = state.deal ? state.deal.offers : [];
  els.offerList.replaceChildren();
  els.historyEmpty.hidden = offers.length > 0;
  for (const offer of [...offers].reverse()) {
    const item = h('li', { class: 'offer-item' });
    item.append(h('div', { class: 'offer-head' },
      h('span', { class: 'offer-who', text: offer.side === 'they' ? 'They' : 'You' }),
      h('span', { class: 'offer-amount', text: money(offer.cents) }),
      h('time', { class: 'offer-time', text: formatTime(offer.at) })
    ));
    if (offer.note) item.append(h('div', { class: 'offer-note', text: offer.note }));
    if (offer.warnings && offer.warnings.length) {
      const list = h('ul', { class: 'warning-list' });
      for (const warning of offer.warnings) {
        list.append(h('li', { class: 'warning-item' },
          h('span', { class: 'warning-icon', 'aria-hidden': 'true', text: '⚠' }),
          h('span', { text: warning })
        ));
      }
      item.append(list);
    }
    els.offerList.append(item);
  }
}

function noteParts(side) {
  if (side === 'they') {
    return { button: els.btnAddNoteThey, wrap: els.noteWrapThey, input: els.noteThey };
  }
  return { button: els.btnAddNoteMe, wrap: els.noteWrapMe, input: els.noteMe };
}

function resetNoteBox(side) {
  const parts = noteParts(side);
  parts.wrap.hidden = true;
  parts.button.hidden = false;
  parts.button.setAttribute('aria-expanded', 'false');
}

function showNoteBox(side) {
  const parts = noteParts(side);
  parts.wrap.hidden = false;
  parts.button.hidden = true;
  parts.button.setAttribute('aria-expanded', 'true');
  parts.input.focus();
}

function clearEntryInputs(side) {
  if (side === 'they') {
    els.inputThey.value = '';
    els.noteThey.value = '';
  } else {
    els.inputMe.value = '';
    els.noteMe.value = '';
  }
  resetNoteBox(side);
}

function openPastWalkAwayConfirm(side, preview) {
  openModal({
    title: 'Save an offer past your walk-away number?',
    nodes: [
      h('p', { text: 'This is past your walk-away number.' }),
      h('p', { text: `You offered ${previewMoney(preview.cents)}. Save it anyway?` })
    ],
    buttons: [
      { key: 'cancel', label: 'Cancel', onClick: () => { renderEntry(side); renderSharedPreview(); } },
      {
        key: 'confirm',
        label: 'Save offer anyway',
        className: 'danger',
        onClick: () => {
          const result = entries.confirmPastWalkAway(side, state.deal);
          if (result.action === 'saved') commitOffer(result);
          else { renderEntry(side); renderSharedPreview(); }
        }
      }
    ],
    onCancel: () => { renderEntry(side); renderSharedPreview(); }
  });
}

function commitOffer(result) {
  state.deal = addOffer(state.deal, {
    side: result.side,
    cents: result.cents,
    at: result.at,
    note: result.note,
    warnings: result.warnings
  });
  clearEntryInputs(result.side);
  const other = result.side === 'they' ? 'me' : 'they';
  entries.cancel(other);
  state.previewSide = other;
  state.dealRevision += 1;
  renderDeal();
  afterDealChanged();
  announce('Offer saved.');
}

function afterDealChanged() {
  if (!state.deal) return;
  if (state.deal.savedAt) {
    persistDeal();
  } else {
    state.saveError = '';
    renderSaveState();
    if (api) api.setUnsaved(hasUnsavedOffers(state.deal)).catch(() => {});
  }
}

function handleEntrySubmit(side) {
  if (!state.deal || state.editingSetup) return;
  state.activeSide = side;
  state.previewSide = side;
  const other = side === 'they' ? 'me' : 'they';
  entries.cancel(other);
  const result = entries.pressEnter(side, state.deal);
  if (result.action === 'error') {
    renderEntry(side);
    renderEntry(other);
    renderSharedPreview();
    announce(result.error);
    return;
  }
  if (result.action === 'preview') {
    renderEntry(side);
    renderEntry(other);
    renderSharedPreview();
    announce('Preview ready. Press Enter again to save.');
    return;
  }
  if (result.action === 'confirm') {
    renderEntry(side);
    renderEntry(other);
    renderSharedPreview();
    openPastWalkAwayConfirm(side, result.preview);
    return;
  }
  if (result.action === 'saved') commitOffer(result);
}

function cancelPreview(side) {
  entries.cancel(side);
  renderEntry(side);
  renderSharedPreview();
  announce('Preview canceled.');
}

function handleUndo() {
  if (!state.deal || !state.deal.offers.length) return;
  state.deal = undoLastOffer(state.deal, Date.now());
  state.dealRevision += 1;
  entries.cancel('they');
  entries.cancel('me');
  renderDeal();
  afterDealChanged();
  announce('Last offer undone.');
}

// ---------- Lines, trades, saving ----------

function renderLine() {
  if (!state.lineOptions || !state.lineOptions.length) return;
  const option = state.lineOptions[state.lineIndex];
  els.lineText.textContent = option.text;
  els.lineKind.textContent = option.label || '';
  els.lineKind.hidden = !option.label;
  els.lineCounter.textContent = `Line ${state.lineIndex + 1} of ${state.lineOptions.length}`;
}

function renderLinesAndTrades() {
  const deal = state.deal;
  if (!deal) return;

  els.tradesSection.hidden = deal.trades.length === 0;
  els.tradeList.replaceChildren();
  for (const trade of deal.trades) {
    const check = h('input', { type: 'checkbox', 'data-trade-id': trade.id });
    check.checked = Boolean(trade.used);
    check.addEventListener('change', () => {
      state.deal = toggleTrade(state.deal, trade.id, Date.now());
      state.dealRevision += 1;
      renderDeal();
      afterDealChanged();
      const next = els.tradeList.querySelector(`input[data-trade-id="${trade.id}"]`);
      if (next) next.focus();
      announce('Trade updated.');
    });
    const label = h('label', {},
      check,
      h('span', {
        class: 'trade-name',
        text: `${trade.kind === 'offer' ? 'I can offer' : 'I want to ask for'}: ${trade.name}`
      })
    );
    els.tradeList.append(h('li', { class: `trade-item${trade.used ? ' done' : ''}` }, label));
  }

  els.linesSection.hidden = false;
  const result = state.result || computeResult(deal);
  const options = generateLineOptions(deal, result);
  const key = [
    result.kind,
    result.message,
    result.number,
    result.theirLast,
    result.yourLast,
    deal.currency,
    deal.unit,
    deal.walkAwayCents,
    JSON.stringify(options)
  ].join('|');
  state.lineOptions = options;
  state.lines = options.map((option) => option.text);
  if (state.linesKey !== key) {
    state.linesKey = key;
    state.lineIndex = 0;
    els.copyStatus.textContent = '';
  }
  if (state.lineIndex >= state.lineOptions.length) state.lineIndex = 0;
  renderLine();
}

function nextLine() {
  if (!state.lineOptions || !state.lineOptions.length) return;
  state.lineIndex = (state.lineIndex + 1) % state.lineOptions.length;
  els.copyStatus.textContent = '';
  renderLine();
}

async function copyLine() {
  if (!state.lineOptions || !state.lineOptions.length || !api) return;
  let result;
  try {
    result = await api.copyText(lineForCopy(state.lineOptions[state.lineIndex]));
  } catch {
    result = { ok: false };
  }
  const message = result && result.ok ? 'Copied.' : 'Copy failed.';
  els.copyStatus.textContent = message;
  announce(message);
  clearTimeout(state.copyTimer);
  state.copyTimer = window.setTimeout(() => { els.copyStatus.textContent = ''; }, 3000);
}

function renderSaveState() {
  const deal = state.deal;
  if (!deal) {
    els.saveError.hidden = true;
    return;
  }
  els.btnSaveDeal.hidden = false;
  els.saveError.hidden = !state.saveError;
  els.saveError.textContent = state.saveError || '';

  if (state.saving) {
    els.saveStatus.textContent = 'Saving…';
    els.saveStatus.classList.remove('saved');
    els.btnSaveDeal.textContent = 'Saving…';
    els.btnSaveDeal.disabled = true;
    return;
  }
  if (deal.savedAt && !deal.dirty) {
    els.saveStatus.textContent = `Saved at ${formatTime(deal.savedAt)}`;
    els.saveStatus.classList.add('saved');
    els.dealNameLabel.textContent = deal.name || '';
    els.btnSaveDeal.textContent = 'Saved';
    els.btnSaveDeal.disabled = true;
    return;
  }
  if (deal.savedAt) {
    els.saveStatus.textContent = state.saveError ? 'Not saved — last saved copy kept' : 'Changes not saved yet';
    els.saveStatus.classList.remove('saved');
    els.dealNameLabel.textContent = deal.name || '';
    els.btnSaveDeal.textContent = 'Save again';
    els.btnSaveDeal.disabled = false;
    return;
  }
  els.saveStatus.textContent = 'In memory only — not saved';
  els.saveStatus.classList.remove('saved');
  els.dealNameLabel.textContent = deal.name ? `(${deal.name})` : '';
  els.btnSaveDeal.textContent = 'Save this deal';
  els.btnSaveDeal.disabled = false;
}

async function persistDeal(nameOverride) {
  if (!api || !state.deal) return { ok: false, error: 'Saving is not available.' };
  if (state.saving) return { ok: false, pending: true };
  const snapshot = state.deal;
  const revision = state.dealRevision;
  const payload = {
    ...snapshot,
    name: nameOverride !== undefined ? cleanName(nameOverride) : snapshot.name
  };
  state.saving = true;
  state.saveError = '';
  renderSaveState();

  let result;
  try {
    result = await api.saveDeal(payload);
  } catch {
    result = { ok: false, error: 'The deal could not be saved. The last saved copy was kept.' };
  }
  state.saving = false;

  if (!result || !result.ok) {
    const message = (result && result.error) || 'The deal could not be saved. The last saved copy was kept.';
    state.saveError = message;
    if (state.deal && state.deal.id === snapshot.id) {
      state.deal = { ...state.deal, dirty: true };
    }
    renderSaveState();
    if (api && state.deal) api.setUnsaved(hasUnsavedOffers(state.deal)).catch(() => {});
    return { ok: false, error: message, code: result && result.code };
  }

  if (state.deal && state.deal.id === snapshot.id) {
    const newer = state.dealRevision !== revision;
    state.deal = {
      ...state.deal,
      savedAt: result.savedAt || state.deal.savedAt || Date.now(),
      name: result.name || state.deal.name || 'Untitled deal',
      dirty: newer,
      updatedAt: result.updatedAt || state.deal.updatedAt
    };
    state.saveError = '';
    renderDeal();
    if (newer && state.deal.savedAt && state.deal.dirty && !state.saving) {
      window.setTimeout(() => {
        if (state.deal && state.deal.savedAt && state.deal.dirty && !state.saving) persistDeal();
      }, 0);
    }
  }
  return { ok: true };
}

function openInfoModal(title, message) {
  openModal({
    title,
    nodes: [h('p', { text: message })],
    buttons: [{ key: 'cancel', label: 'Close' }]
  });
}

function showRestartNotice() {
  openModal({
    title: 'The window restarted.',
    nodes: [h('p', { text: 'The window restarted. Offers that were not saved are gone.' })],
    buttons: [{ key: 'cancel', label: 'Close' }]
  });
}

function openSaveDialog() {
  if (!state.deal) return;
  const nameInput = h('input', {
    type: 'text',
    id: 'save-name',
    maxlength: '80',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: 'Untitled deal',
    'data-autofocus': true
  });
  nameInput.value = state.deal.name || '';
  const errorEl = h('p', { class: 'field-error', role: 'alert' });
  let saveBtn = null;

  const doSave = async () => {
    errorEl.textContent = '';
    if (saveBtn) saveBtn.disabled = true;
    const result = await persistDeal(nameInput.value);
    if (saveBtn) saveBtn.disabled = false;
    if (result && result.ok) {
      closeModal();
      announce('Deal saved.');
    } else if (result && !result.pending) {
      errorEl.textContent = result.error || 'The deal could not be saved.';
    }
  };

  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.repeat) {
      event.preventDefault();
      if (saveBtn) saveBtn.click();
    }
  });

  openModal({
    title: 'Save this deal',
    nodes: [
      h('p', { text: "This deal will be encrypted with this computer's protected storage in the app data folder." }),
      h('label', { for: 'save-name', text: 'Deal name (optional)' }),
      nameInput,
      h('p', { class: 'hint', text: 'Leave blank for "Untitled deal".' }),
      errorEl
    ],
    buttons: [
      { key: 'cancel', label: 'Cancel' },
      {
        key: 'save',
        label: 'Save deal',
        className: 'primary',
        close: false,
        ref: (el) => { saveBtn = el; },
        onClick: doSave
      }
    ]
  });
}

function handleSaveClick() {
  if (!state.deal) return;
  if (!state.deal.savedAt) {
    openSaveDialog();
    return;
  }
  if (state.deal.dirty || state.saveError) {
    persistDeal().then((result) => {
      if (result && result.ok) announce('Deal saved.');
      else if (result && !result.pending) openInfoModal('Save this deal', result.error || 'The deal could not be saved.');
    });
  }
}

async function openSavedDeals() {
  if (!api) return;
  let result;
  try {
    result = await api.listDeals();
  } catch {
    result = { ok: false, error: 'Saved deals could not be listed.' };
  }
  if (!result || !result.ok) {
    openInfoModal('Saved deals', (result && result.error) || 'Saved deals could not be listed.');
    return;
  }
  const nodes = [];
  if (!result.deals.length) {
    nodes.push(h('p', { text: 'No saved deals yet.' }));
  } else {
    const list = h('ul', { class: 'deal-list' });
    for (const item of result.deals) {
      const li = h('li', { class: 'deal-list-item' });
      if (item.id) li.dataset.dealId = item.id;
      li.append(h('div', { class: 'deal-list-head' },
        h('strong', { text: item.name || 'Untitled deal' }),
        h('span', { class: 'muted', text: item.updatedAt ? formatTime(item.updatedAt) : '' })
      ));
      if (item.damaged || item.unavailable) {
        li.append(h('p', { class: 'damaged', text: item.error || 'This saved deal is damaged or incomplete and could not be opened.' }));
      }
      const actions = h('div', { class: 'deal-list-actions' });
      if (!item.damaged && !item.unavailable && item.id) {
        const openBtn = h('button', { type: 'button', className: 'primary', text: 'Open' });
        openBtn.addEventListener('click', () => {
          closeModal(false);
          requestOpenSavedDeal(item);
        });
        actions.append(openBtn);
      }
      if (item.id) {
        const delBtn = h('button', { type: 'button', className: 'danger', text: 'Delete' });
        delBtn.addEventListener('click', () => {
          closeModal(false);
          confirmDeleteSaved(item);
        });
        actions.append(delBtn);
      }
      li.append(actions);
      list.append(li);
    }
    nodes.push(list);
  }
  openModal({
    title: 'Saved deals',
    nodes,
    buttons: [{ key: 'cancel', label: 'Close' }]
  });
}

function requestOpenSavedDeal(item) {
  if (state.deal && hasUnsavedOffers(state.deal)) {
    openModal({
      title: 'Open another deal?',
      nodes: [
        h('p', { text: 'You have offers that are not saved.' }),
        h('p', { text: 'Choose Cancel and save this deal first, or open the saved deal without saving.' })
      ],
      buttons: [
        { key: 'cancel', label: 'Cancel' },
        {
          key: 'confirm',
          label: 'Open without saving',
          className: 'danger',
          onClick: () => loadSavedDeal(item.id)
        }
      ]
    });
    return;
  }
  loadSavedDeal(item.id);
}

async function loadSavedDeal(id) {
  let result;
  try {
    result = await api.openDeal(id);
  } catch {
    result = { ok: false, error: 'This saved deal is damaged or incomplete and could not be opened.' };
  }
  if (!result || !result.ok) {
    openInfoModal('Saved deal', (result && result.error) || 'This saved deal is damaged or incomplete and could not be opened.');
    return;
  }
  state.deal = { ...result.deal, dirty: false };
  state.dealRevision += 1;
  state.editingSetup = false;
  state.activeSide = 'they';
  state.lines = [];
  state.lineOptions = [];
  state.linesKey = '';
  state.lineIndex = 0;
  state.saving = false;
  state.saveError = '';
  entries.resetAll();
  clearEntryInputs('they');
  clearEntryInputs('me');
  showDealScreen();
  renderDeal();
  announce('Saved deal opened.');
}

function confirmDeleteSaved(item) {
  openModal({
    title: 'Delete saved deal?',
    nodes: [h('p', { text: `Delete "${item.name || 'Untitled deal'}"? This cannot be undone.` })],
    buttons: [
      { key: 'cancel', label: 'Cancel' },
      {
        key: 'confirm',
        label: 'Delete',
        className: 'danger',
        onClick: async () => {
          let result;
          try {
            result = await api.deleteDeal(item.id);
          } catch {
            result = { ok: false, error: 'The saved deal could not be deleted.' };
          }
          if (!result || !result.ok) {
            openInfoModal('Delete saved deal', (result && result.error) || 'The saved deal could not be deleted.');
            return;
          }
          if (state.deal && state.deal.id === item.id) {
            state.deal = { ...state.deal, savedAt: null, dirty: true };
            state.saveError = '';
            renderDeal();
          }
          openSavedDeals();
        }
      }
    ]
  });
}

// ---------- Settings and About ----------

function shortcutStatusNode(key) {
  return h('p', { class: 'shortcut-status', id: `shortcut-status-${key}` });
}

function openSettings() {
  const protection = h('input', { type: 'checkbox', id: 'set-protection', 'data-autofocus': true });
  protection.checked = Boolean(state.settings.contentProtection);

  const shortcutInputs = {};
  const statusEls = {};
  const shortcutNodes = [];
  for (const [key, label] of SHORTCUT_ROWS) {
    const input = h('input', {
      type: 'text',
      id: `shortcut-${key}`,
      maxlength: '80',
      autocomplete: 'off',
      spellcheck: 'false'
    });
    input.value = state.settings.shortcuts[key] || '';
    shortcutInputs[key] = input;
    const statusEl = shortcutStatusNode(key);
    statusEls[key] = statusEl;
    shortcutNodes.push(h('div', { class: 'shortcut-row' },
      h('label', { for: `shortcut-${key}`, text: label }),
      input,
      statusEl
    ));
  }

  const refreshStatus = (key) => {
    const info = state.shortcuts[key];
    const el = statusEls[key];
    if (info && info.registered) {
      el.textContent = 'Registered.';
      el.className = 'shortcut-status';
    } else {
      el.textContent = `Not registered: ${(info && info.reason) || 'unknown reason'}.`;
      el.className = 'shortcut-status bad';
    }
  };
  for (const [key] of SHORTCUT_ROWS) refreshStatus(key);

  const errorEl = h('p', { class: 'field-error', role: 'alert' });
  let saveBtn = null;

  const save = async () => {
    errorEl.textContent = '';
    const shortcuts = {};
    for (const [key] of SHORTCUT_ROWS) {
      const value = shortcutInputs[key].value.trim();
      if (!value) {
        errorEl.textContent = 'Enter a shortcut for every action.';
        shortcutInputs[key].focus();
        return;
      }
      shortcuts[key] = value;
    }
    if (saveBtn) saveBtn.disabled = true;
    try {
      const result = await api.saveSettings({ contentProtection: protection.checked, shortcuts });
      if (!result || !result.ok) {
        errorEl.textContent = (result && result.error) || 'Settings could not be saved.';
        return;
      }
      state.settings = result.settings;
      state.shortcuts = result.shortcuts;
      for (const [key] of SHORTCUT_ROWS) {
        shortcutInputs[key].value = state.settings.shortcuts[key];
        refreshStatus(key);
      }
      renderShortcutAlert();
      const failed = Object.values(state.shortcuts).some((item) => item && !item.registered);
      if (failed) {
        errorEl.textContent = 'Settings saved, but one or more shortcuts could not be registered. See the status below.';
        announce('Settings saved. A shortcut is not active.');
      } else {
        closeModal();
        announce('Settings saved.');
      }
    } catch {
      errorEl.textContent = 'Settings could not be saved.';
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };

  openModal({
    title: 'Settings',
    nodes: [
      h('div', { class: 'settings-group' },
        h('label', { class: 'radio', for: 'set-protection' },
          protection,
          h('span', { text: 'Hide this window from screen sharing (best effort)' })
        ),
        h('p', {
          class: 'hint',
          text: 'Screen-sharing protection is best effort. It does not hide this window from a phone camera or from someone in the room.'
        })
      ),
      h('div', { class: 'settings-group' },
        h('h3', { text: 'Shortcuts' }),
        h('p', {
          class: 'hint',
          text: 'Only the two typing shortcuts take keyboard focus. Show / hide and hide at once never do.'
        }),
        ...shortcutNodes,
        h('p', {
          class: 'hint',
          text: 'If another program already uses a shortcut, its status will say so after you save.'
        })
      ),
      errorEl
    ],
    buttons: [
      {
        key: 'save',
        label: 'Save settings',
        className: 'primary',
        close: false,
        ref: (el) => { saveBtn = el; },
        onClick: save
      },
      { key: 'cancel', label: 'Close' }
    ],
    onCancel: () => {
      els.btnSettings.focus();
    }
  });
}

function openAbout() {
  const n = state.names;
  openModal({
    title: `About ${n.appName || ''}`.trim(),
    nodes: [
      h('h3', { text: 'Short notice' }),
      h('p', { text: n.shortNotice || '' }),
      h('p', { text: `Publisher: ${n.publisher || ''}` }),
      h('p', { text: `Contact: ${n.contact || ''}` }),
      h('p', { text: `Website: ${n.website || ''}` }),
      h('p', { text: `Version ${n.version || ''}. License: ${n.license || 'MIT'}.` }),
      h('p', { text: 'Window placement and overlay behavior are adapted from an earlier Ridgepost Labs project under the MIT License.' })
    ],
    buttons: [{ key: 'cancel', label: 'Close' }],
    onCancel: () => {
      els.btnAbout.focus();
    }
  });
}

// ---------- App events and initialization ----------

function dealMenuItems() {
  return [els.btnOpenDeals, els.btnEditSetup, els.btnNewDeal];
}

function openDealMenu(target = 'first') {
  if (!state.deal) return;
  els.dealMenu.hidden = false;
  els.btnDealMenu.setAttribute('aria-expanded', 'true');
  const items = dealMenuItems();
  const item = target === 'last' ? items[items.length - 1] : items[0];
  if (item) item.focus();
}

function closeDealMenu(focusButton = false) {
  if (!els.dealMenu || !els.btnDealMenu) return;
  const wasOpen = !els.dealMenu.hidden;
  els.dealMenu.hidden = true;
  els.btnDealMenu.setAttribute('aria-expanded', 'false');
  if (focusButton && wasOpen) els.btnDealMenu.focus();
}

function toggleDealMenu() {
  if (els.dealMenu.hidden) openDealMenu('first');
  else closeDealMenu(true);
}

function focusEntry(side) {
  const input = side === 'they' ? els.inputThey : els.inputMe;
  input.focus();
  input.select();
}

function handleTypingShortcut(side) {
  if (state.modal) {
    const dialog = state.modal.dialog;
    if (!dialog.contains(document.activeElement)) {
      const target = dialog.querySelector('[data-autofocus]') || dialog.querySelector(FOCUSABLE) || dialog;
      if (target && typeof target.focus === 'function') target.focus();
    }
    return;
  }
  if (!els.setupScreen.hidden || !state.deal) {
    showSetupShortcutMessage();
    return;
  }
  clearSetupShortcutMessage();
  focusEntry(side);
}

function onAppEvent(payload) {
  if (!payload || typeof payload !== 'object') return;
  if (payload.type === 'settings' && payload.settings) {
    state.settings = payload.settings;
    renderShortcutAlert();
    return;
  }
  if (payload.type === 'shortcuts' && payload.shortcuts) {
    state.shortcuts = payload.shortcuts;
    renderShortcutAlert();
    return;
  }
  if (payload.type === 'command' && payload.name) {
    if (payload.name === 'focus-their') handleTypingShortcut('they');
    else if (payload.name === 'focus-mine') handleTypingShortcut('me');
    else if (payload.name === 'new-deal') requestNewDeal();
    else if (payload.name === 'open-settings') openSettings();
  }
}

function bindEntry(side) {
  const input = side === 'they' ? els.inputThey : els.inputMe;
  const note = side === 'they' ? els.noteThey : els.noteMe;
  const form = side === 'they' ? els.formThey : els.formMe;
  const addNoteBtn = side === 'they' ? els.btnAddNoteThey : els.btnAddNoteMe;
  const other = side === 'they' ? 'me' : 'they';

  input.addEventListener('focus', () => { state.activeSide = side; });
  note.addEventListener('focus', () => { state.activeSide = side; });
  input.addEventListener('input', () => {
    state.activeSide = side;
    state.previewSide = side;
    entries.cancel(other);
    entries.setText(side, input.value);
    renderEntry(side);
    renderEntry(other);
    renderSharedPreview();
  });
  note.addEventListener('input', () => {
    state.activeSide = side;
    state.previewSide = side;
    entries.cancel(other);
    entries.setNote(side, note.value);
    renderEntry(side);
    renderEntry(other);
    renderSharedPreview();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    handleEntrySubmit(side);
  });
  addNoteBtn.addEventListener('click', () => showNoteBox(side));
}

function bindStaticHandlers() {
  els.setupForm.addEventListener('submit', handleSetupSubmit);
  els.btnCancelEdit.addEventListener('click', cancelEditSetup);
  els.btnSaveDeal.addEventListener('click', handleSaveClick);
  els.btnOpenDealsSetup.addEventListener('click', openSavedDeals);
  els.btnNextLine.addEventListener('click', nextLine);
  els.btnCopyLine.addEventListener('click', copyLine);
  els.btnUndo.addEventListener('click', handleUndo);
  els.btnHideLimits.addEventListener('click', () => {
    state.hideLimits = !state.hideLimits;
    if (state.deal) renderLimits(state.deal, computeResult(state.deal));
  });
  els.btnSettings.addEventListener('click', openSettings);
  els.btnAbout.addEventListener('click', openAbout);
  els.btnHide.addEventListener('click', () => {
    if (api) api.hideWindow();
    else window.close();
  });

  els.btnDealMenu.addEventListener('click', toggleDealMenu);
  els.btnDealMenu.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openDealMenu(event.key === 'ArrowUp' ? 'last' : 'first');
    } else if (event.key === 'Escape' && !els.dealMenu.hidden) {
      event.preventDefault();
      closeDealMenu(true);
    }
  });
  els.dealMenu.addEventListener('keydown', (event) => {
    const items = dealMenuItems();
    const index = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length].focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length].focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeDealMenu(true);
    } else if (event.key === 'Tab') {
      closeDealMenu(false);
    }
  });
  els.btnOpenDeals.addEventListener('click', () => {
    closeDealMenu(false);
    openSavedDeals();
  });
  els.btnEditSetup.addEventListener('click', () => {
    closeDealMenu(false);
    openSetupForEdit();
  });
  els.btnNewDeal.addEventListener('click', () => {
    closeDealMenu(false);
    requestNewDeal();
  });
  document.addEventListener('click', (event) => {
    if (!els.dealMenu.hidden && event.target && typeof event.target.closest === 'function'
      && !event.target.closest('.menu-wrap')) {
      closeDealMenu(false);
    }
  });

  bindEntry('they');
  bindEntry('me');

  // Repeated Enter must never activate any button, menu item or entry twice.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !event.repeat) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!els.dealMenu.hidden) {
        event.preventDefault();
        closeDealMenu(true);
        return;
      }
      if (state.modal) {
        event.preventDefault();
        cancelModal();
        return;
      }
      if (state.deal && !els.dealScreen.hidden) {
        const candidates = [state.previewSide, 'they', 'me'];
        const side = candidates.find((item) => entries.get(item).preview);
        if (side) {
          event.preventDefault();
          cancelPreview(side);
        }
      }
      return;
    }
    if (event.key === 'Tab' && state.modal) trapModalFocus(event);
  });
}

async function init() {
  bindStaticHandlers();
  if (!api) {
    announce('Desktop features are unavailable.');
    startNewDeal(false);
    return;
  }
  let crashNotice = '';
  try {
    const initial = await api.getState();
    if (initial && initial.ok) {
      state.settings = initial.settings;
      state.shortcuts = initial.shortcuts || {};
      state.names = { ...state.names, ...(initial.names || {}) };
      crashNotice = initial.crashNotice || '';
      if (state.names.appName) {
        document.title = state.names.appName;
        els.appTitle.textContent = state.names.appName;
      }
    }
  } catch {
    // Keep defaults so setup still works.
  }
  renderShortcutAlert();
  startNewDeal(false);
  if (crashNotice === 'restarted') showRestartNotice();
  api.onEvent(onAppEvent);
}

init();
