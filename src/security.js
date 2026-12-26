'use strict';

const path = require('path');
const { pathToFileURL } = require('url');

function createGuards(appDir) {
  const appFile = path.resolve(appDir, 'src', 'index.html');
  const appPath = appFile.toLowerCase();
  const appUrl = pathToFileURL(appFile).href;
  const srcRoot = path.resolve(appDir, 'src').toLowerCase() + path.sep;
  const preloadPath = path.resolve(appDir, 'preload.js').toLowerCase();

  function normalizeFileUrl(raw) {
    if (typeof raw !== 'string' || !raw) return '';
    try {
      const url = new URL(raw);
      if (url.protocol !== 'file:') return '';
      return decodeURIComponent(url.pathname)
        .replace(/^\/([A-Za-z]:)/, '$1')
        .replace(/\//g, '\\')
        .toLowerCase();
    } catch {
      return '';
    }
  }

  function isAppUrl(raw) {
    return normalizeFileUrl(raw) === appPath;
  }

  function isAppResourceUrl(raw) {
    const pathname = normalizeFileUrl(raw);
    if (!pathname) return false;
    return pathname.startsWith(srcRoot) || pathname === preloadPath;
  }

  return { appFile, appPath, appUrl, srcRoot, preloadPath, isAppUrl, isAppResourceUrl };
}

// Same policy for main and the hidden probe: no downloads, no non-app
// requests, and every permission refused.
function secureSession(ses, isAppResourceUrl) {
  ses.setSpellCheckerEnabled(false);
  ses.on('will-download', (event) => event.preventDefault());
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (isAppResourceUrl(details.url)) return callback({ cancel: false });
    return callback({ cancel: true });
  });
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  try { ses.setDevicePermissionHandler(() => false); } catch { /* ignore */ }
  try {
    ses.setDisplayMediaRequestHandler((_request, callback) => callback(null), { useSystemPicker: false });
  } catch { /* ignore */ }
  try {
    ses.setBluetoothPairingHandler((_details, callback) => callback({ confirmed: false }));
  } catch { /* ignore */ }
}

module.exports = { createGuards, secureSession };
