'use strict';

// Launches the packaged app on a hidden Windows desktop with a temporary
// --user-data-dir, drives the real UI over CDP, then verifies the saved deal.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const root = path.resolve(__dirname, '..', '..');
const exe = path.join(root, 'dist', 'win-unpacked', 'Haggister.exe');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'haggister-packaged-'));
const userData = path.join(tmpRoot, 'userdata');
const decoy = path.join(tmpRoot, 'decoy-env');
fs.mkdirSync(userData, { recursive: true });
const launcher = path.join(tmpRoot, 'launch-hidden.ps1');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let launcherChild = null;
const keepAlive = setInterval(() => {}, 1000);

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function writeLauncher() {
  const ps = `param([string]$Exe, [string]$AppArgs, [string]$Desktop)
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class HiddenDesk {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct STARTUPINFO {
    public int cb; public string lpReserved; public string lpDesktop; public string lpTitle;
    public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
    public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
  public static IntPtr hDesktop;
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr CreateDesktop(string name, IntPtr dev, IntPtr dm, int flags, uint access, IntPtr sa);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] public static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll")] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll")] public static extern bool GetExitCodeProcess(IntPtr h, out uint code);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
  public static PROCESS_INFORMATION Launch(string exe, string args, string desktop) {
    hDesktop = CreateDesktop(desktop, IntPtr.Zero, IntPtr.Zero, 0, 0x000F01FF, IntPtr.Zero);
    if (hDesktop == IntPtr.Zero) throw new Exception("CreateDesktop failed");
    var si = new STARTUPINFO(); si.cb = Marshal.SizeOf(si); si.lpDesktop = desktop; si.dwFlags = 1; si.wShowWindow = 0;
    var pi = new PROCESS_INFORMATION();
    var cmd = new StringBuilder("\\"" + exe + "\\" " + args);
    if (!CreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, System.IO.Path.GetDirectoryName(exe), ref si, out pi)) throw new Exception("CreateProcess failed " + Marshal.GetLastWin32Error());
    return pi;
  }
  public static void CloseDesktopHandle() { if (hDesktop != IntPtr.Zero) { CloseDesktop(hDesktop); hDesktop = IntPtr.Zero; } }
}
"@
$pi = [HiddenDesk]::Launch($Exe, $AppArgs, $Desktop)
Write-Output ("PID=" + $pi.dwProcessId)
[void][HiddenDesk]::WaitForSingleObject($pi.hProcess, 60000)
[uint32]$code = 999
[void][HiddenDesk]::GetExitCodeProcess($pi.hProcess, [ref]$code)
Write-Output ("EXIT=" + $code)
[void][HiddenDesk]::CloseHandle($pi.hThread)
[void][HiddenDesk]::CloseHandle($pi.hProcess)
[HiddenDesk]::CloseDesktopHandle()
`;
  fs.writeFileSync(launcher, ps, 'utf8');
}

function cdpClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    let nextId = 1;
    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = nextId++;
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() { try { ws.close(); } catch { /* ignore */ } }
      });
    });
    ws.addEventListener('error', (error) => reject(error));
    ws.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (!msg.id || !pending.has(msg.id)) return;
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
    });
  });
}

async function waitForTarget(port, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await response.json();
      const page = list.find((item) => item.type === 'page' && item.url.includes('app.asar'));
      if (page) return page;
    } catch { /* not ready yet */ }
    await sleep(120);
  }
  throw new Error('Packaged app page did not appear on the debugging port.');
}

async function main() {
  const port = await freePort();
  writeLauncher();
  const desktop = `HaggisterHidden${process.pid}${Date.now()}`;
  const appArgs = `--user-data-dir="${userData}" --remote-debugging-port=${port} --no-first-run`;
  const child = spawn('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', launcher,
    '-Exe', exe, '-AppArgs', appArgs, '-Desktop', desktop
  ], {
    env: { ...process.env, HAGGISTER_USER_DATA: decoy },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  launcherChild = child;
  let childOut = '';
  let childErr = '';
  child.stdout.on('data', (d) => { childOut += d.toString(); });
  child.stderr.on('data', (d) => { childErr += d.toString(); });
  let childExit = null;
  child.on('exit', (code) => { childExit = code; });

  const page = await waitForTarget(port);
  const ws = await cdpClient(page.webSocketDebuggerUrl);
  const evalJs = async (expression) => {
    const result = await ws.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error('Page evaluation failed: ' + JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitFor = async (label, expression, timeout = 8000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        if (await evalJs(expression)) return true;
      } catch { /* page may still be settling */ }
      await sleep(70);
    }
    throw new Error(`Timed out waiting for ${label}`);
  };
  const rectOf = (expression) => evalJs(`(() => { const el = ${expression}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, iw: innerWidth, ih: innerHeight }; })()`);
  const clickRect = async (rect) => {
    if (!rect) throw new Error('Click target was missing');
    await ws.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', buttons: 1, clickCount: 1 });
    await ws.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(70);
  };
  const click = async (selector) => {
    await waitFor(`visible ${selector}`, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`);
    const box = await rectOf(`document.querySelector(${JSON.stringify(selector)})`);
    if (!box || box.x < 0 || box.y < 0 || box.x > box.iw || box.y > box.ih) throw new Error(`Off-screen click target: ${selector} ${JSON.stringify(box)}`);
    await clickRect(box);
  };
  const insert = async (text) => {
    await ws.send('Input.insertText', { text: String(text) });
    await sleep(50);
  };
  const typeInto = async (selector, text) => {
    await click(selector);
    await insert(text);
  };
  const pressEnter = async () => {
    await ws.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
    await ws.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await sleep(60);
  };

  await waitFor('setup screen', "document.getElementById('setup-screen') && document.getElementById('setup-screen').hidden === false");
  await typeInto('#setup-goal', '95000');
  await typeInto('#setup-walkaway', '85000');
  await typeInto('#setup-opening', '102000');
  await click('#btn-start');
  await waitFor('deal screen', "document.getElementById('deal-screen').hidden === false");
  await typeInto('#input-they', '95000');
  await pressEnter();
  await waitFor('preview', "document.getElementById('shared-preview').hidden === false");
  await pressEnter();
  await waitFor('first offer saved', "document.getElementById('offer-list').children.length === 1");
  const state = await evalJs(`(() => ({
    suggestion: document.getElementById('suggestion-number').textContent,
    message: document.getElementById('suggestion-message').textContent,
    line: document.getElementById('line-text').textContent,
    offers: document.getElementById('offer-list').children.length
  }))()`);
  if (!state.message.includes('Their offer meets your goal.') || state.offers !== 1) {
    throw new Error('Packaged deal did not accept the offer: ' + JSON.stringify(state));
  }

  await click('#btn-save-deal');
  await waitFor('save dialog', "Boolean(document.getElementById('save-name'))");
  await typeInto('#save-name', 'Packaged test');
  const saveRect = await rectOf("Array.from(document.querySelectorAll('#modal-root .modal-actions button')).find((b) => b.textContent.trim() === 'Save deal')");
  await clickRect(saveRect);
  await waitFor('saved status', "document.getElementById('save-status').textContent.startsWith('Saved at') && !document.querySelector('#modal-root .modal')");

  await click('#btn-deal-menu');
  await waitFor('deal menu', "document.getElementById('deal-menu').hidden === false");
  await click('#btn-open-deals');
  await waitFor('saved list', "Boolean(document.querySelector('#modal-root .deal-list-item')) && document.getElementById('modal-root').textContent.includes('Packaged test')");
  const openRect = await rectOf("Array.from(document.querySelectorAll('#modal-root .deal-list-item')).find((row) => row.textContent.includes('Packaged test')).querySelector('button.primary')");
  await clickRect(openRect);
  await waitFor('reopened deal', "!document.querySelector('#modal-root .modal') && document.getElementById('deal-screen').hidden === false && document.getElementById('offer-list').textContent.includes('$95,000')");
  const reopened = await evalJs(`(() => ({
    offers: document.getElementById('offer-list').children.length,
    status: document.getElementById('save-status').textContent,
    name: document.getElementById('deal-name-label').textContent
  }))()`);
  if (reopened.offers !== 1 || !reopened.status.startsWith('Saved at')) {
    throw new Error('Packaged deal reopen failed: ' + JSON.stringify(reopened));
  }

  // Close through the browser-level CDP command.
  let closeSent = false;
  try {
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    if (version.webSocketDebuggerUrl) {
      const browserWs = await cdpClient(version.webSocketDebuggerUrl);
      browserWs.send('Browser.close').catch(() => null);
      closeSent = true;
      await sleep(150);
      browserWs.close();
    }
  } catch { /* fall through to page close */ }
  if (!closeSent) {
    ws.send('Browser.close').catch(() => null);
    await sleep(150);
  }
  ws.close();
  const start = Date.now();
  while (childExit === null && Date.now() - start < 8000) await sleep(100);
  if (childExit === null) {
    throw new Error('Packaged app did not close cleanly after Browser.close.');
  }
  const dealsDir = path.join(userData, 'deals');
  const deals = fs.existsSync(dealsDir) ? fs.readdirSync(dealsDir).filter((f) => f.endsWith('.haggister')) : [];
  const decoyExists = fs.existsSync(decoy);
  if (deals.length !== 1 || decoyExists) {
    throw new Error(`Packaged data check failed: deals=${JSON.stringify(deals)} decoyExists=${decoyExists}`);
  }
  if (!childOut.includes('EXIT=0')) throw new Error('Packaged app exit was not clean: ' + childOut.trim());
  if (/Error:|Unhandled|TypeError|ReferenceError/i.test(childErr)) {
    throw new Error('Packaged app wrote errors: ' + childErr);
  }
  const summary = {
    ok: true,
    hiddenDesktop: true,
    userDataOption: '--user-data-dir',
    state,
    reopened,
    deals,
    decoyEnvBlocked: !decoyExists,
    launcherExitCode: childExit,
    appOutput: childOut.trim(),
    stderr: childErr.trim()
  };
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
}

main().catch((error) => {
  process.stderr.write((error && error.stack) || String(error) + '\n');
  process.exitCode = 1;
}).finally(async () => {
  clearInterval(keepAlive);
  if (launcherChild && launcherChild.exitCode === null) {
    try { spawnSync('taskkill', ['/PID', String(launcherChild.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ignore */ }
    await sleep(300);
  }
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
});
