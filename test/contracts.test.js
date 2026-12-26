'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createDeal, addOffer, undoLastOffer } = require('../src/deal');
const { computeResult } = require('../src/math');
const { generateLines } = require('../src/lines');
const NAMES = require('../src/names');

const root = path.resolve(__dirname, '..');
const c = (v) => Math.round(Number(v) * 100);

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function textFiles() {
  return walk(root).filter((file) => !/\.(png|ico|jpg|exe|dll)$/i.test(file));
}

test('undo restores the exact earlier offer, suggestion and lines state', () => {
  const base = createDeal({
    direction: 'higher',
    currency: '$',
    unit: 'per year',
    goalCents: c(95000),
    walkAwayCents: c(85000),
    openingCents: c(102000),
    trades: [{ id: 't1', name: 'start date', kind: 'offer', used: false }]
  }, { id: 'undo-deal', now: 1 }).deal;
  const one = addOffer(base, { side: 'they', cents: c(80000), at: 10, note: 'first' });
  const two = addOffer(one, { side: 'me', cents: c(102000), at: 20, note: 'second' });
  const three = addOffer(two, { side: 'they', cents: c(84000), at: 30, note: 'third' });

  const snap = (deal) => {
    const result = computeResult(deal);
    return {
      direction: deal.direction,
      goalCents: deal.goalCents,
      walkAwayCents: deal.walkAwayCents,
      openingCents: deal.openingCents,
      trades: JSON.parse(JSON.stringify(deal.trades)),
      offers: JSON.parse(JSON.stringify(deal.offers)),
      result: JSON.parse(JSON.stringify(result)),
      lines: generateLines(deal, result)
    };
  };

  const before = snap(two);
  assert.notDeepEqual(snap(three), before);
  const undone = undoLastOffer(three, 40);
  assert.deepEqual(snap(undone), before);
});

test('renderer uses plain text only and HTML has a strict CSP with no inline code', () => {
  const renderer = read('src/renderer.js');
  for (const sink of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
    assert.equal(renderer.includes(sink), false, `renderer contains ${sink}`);
  }
  assert.ok(renderer.includes('textContent'));
  assert.ok(renderer.includes('createElement'));

  const html = read('src/index.html');
  assert.ok(html.includes('default-src \'none\''));
  assert.ok(html.includes('script-src \'self\''));
  assert.ok(html.includes('style-src \'self\''));
  assert.ok(html.includes('connect-src \'none\''));
  assert.ok(html.includes('media-src \'none\''));
  assert.ok(html.includes('form-action \'none\''));
  assert.equal(/<script[^>]+src=["']https?:/i.test(html), false);
  assert.equal(/<link[^>]+href=["']https?:/i.test(html), false);
  assert.equal(/\son[a-z]+\s*=/i.test(html), false, 'inline event handler in HTML');
  assert.equal(/\sstyle\s*=/i.test(html), false, 'inline style in HTML');
});

test('main and shared security enable isolation, sandbox, navigation blocks and refusals', () => {
  const main = read('main.js');
  const security = read('src/security.js');
  const preload = read('preload.js');

  for (const line of [
    'contextIsolation: true',
    'sandbox: true',
    'nodeIntegration: false',
    'nodeIntegrationInWorker: false',
    'webSecurity: true',
    'webviewTag: false',
    'devTools: false'
  ]) {
    assert.ok(main.includes(line), `main missing ${line}`);
  }
  assert.ok(main.includes('setWindowOpenHandler(() => ({ action: \'deny\' }))'));
  assert.ok(main.includes("on('will-navigate'"));
  assert.ok(main.includes("on('will-redirect'"));
  assert.ok(main.includes("on('will-attach-webview'"));
  assert.ok(main.includes('setContentProtection'));
  assert.ok(main.includes('requestSingleInstanceLock'));
  assert.ok(main.includes('secureSession(session.defaultSession'));

  assert.ok(security.includes('ses.webRequest.onBeforeRequest'));
  assert.ok(security.includes('ses.on(\'will-download\', (event) => event.preventDefault())'));
  assert.ok(security.includes('setPermissionRequestHandler((_wc, _permission, callback) => callback(false))'));
  assert.ok(security.includes('setPermissionCheckHandler(() => false)'));
  assert.ok(security.includes('setDevicePermissionHandler(() => false)'));
  assert.ok(security.includes('setDisplayMediaRequestHandler'));
  assert.ok(security.includes('callback(null)'));

  assert.equal(preload.includes("ipcRenderer.invoke('deal:save'"), true);
  assert.equal(/sendSync|nodeIntegration|require\(['"][^e]/.test(preload), false);
});

test('app source contains no listening, recording, speech, Ollama or outbound network code', () => {
  const files = textFiles().filter((file) => {
    const rel = path.relative(root, file).split(path.sep).join('/');
    return rel.startsWith('src/') || rel === 'main.js' || rel === 'preload.js' || rel === 'scripts/bundle-renderer.js';
  });
  const forbidden = [
    /getUserMedia\s*\(/,
    /speechRecognition/i,
    /AudioContext/,
    /MediaRecorder/,
    /\bwhisper\b/i,
    /\bollama\b/i,
    /child_process/,
    /\bfetch\s*\(/,
    /XMLHttpRequest/,
    /new\s+WebSocket/,
    /EventSource/,
    /shell\.openExternal/,
    /setDisplayMediaRequestHandler\([^)]*sources/
  ];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file).split(path.sep).join('/');
    for (const pattern of forbidden) {
      assert.equal(pattern.test(content), false, `${rel} matched forbidden ${pattern}`);
    }
  }
});

test('names stay consistent with package metadata and no private identity leaks', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, NAMES.PACKAGE_NAME);
  assert.equal(pkg.productName, NAMES.PRODUCT_NAME);
  assert.equal(pkg.author, `${NAMES.PUBLISHER} <${NAMES.CONTACT_EMAIL}>`);
  assert.equal(pkg.homepage, NAMES.WEBSITE);
  assert.equal(pkg.license, NAMES.LICENSE);
  assert.equal(pkg.devDependencies.electron, '45.8.2');
  assert.deepEqual(pkg.dependencies, {});

  const generalPatterns = [
    /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`]+/,
    /\\\\[^\\\s]+\\Users\\[^\\\s]+/i
  ];
  const privateTerms = (process.env.HAGGISTER_PRIVATE_TERMS || '')
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean);

  for (const file of textFiles()) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const content = fs.readFileSync(file, 'utf8');
    for (const pattern of generalPatterns) {
      assert.equal(pattern.test(content), false, `${rel} contains a user-profile path`);
    }
    for (const term of privateTerms) {
      assert.equal(content.toLowerCase().includes(term.toLowerCase()), false,
        `${rel} contains a private term from HAGGISTER_PRIVATE_TERMS`);
    }
  }
});

test('required short notice is present in the names file for README and About', () => {
  const expected = 'It does simple math on the numbers you type. It is not legal or financial advice, and the decision is yours. It never listens or records.';
  assert.equal(NAMES.SHORT_NOTICE, expected);
  assert.ok(read('src/renderer.js').includes('n.shortNotice'));
});

test('README describes no runtime packages and Electron 45.8.2 as a development dependency', () => {
  const pkg = JSON.parse(read('package.json'));
  const readme = read('README.md');
  assert.deepEqual(pkg.dependencies, {});
  assert.equal(pkg.devDependencies.electron, '45.8.2');
  assert.match(readme, /no runtime packages/i);
  assert.match(readme, /Electron `45\.8\.2`/);
  assert.equal(/only runtime dependency is Electron/i.test(readme), false);
});
