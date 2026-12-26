'use strict';

// Every name-based value lives here so the working title can change in one place.
// package.json mirrors the product/package/app-id values for Electron and npm.
const NAMES = Object.freeze({
  PACKAGE_NAME: 'haggister',
  APP_NAME: 'Haggister',
  PRODUCT_NAME: 'Haggister',
  APP_ID: 'net.ridgepostlabs.haggister',
  PUBLISHER: 'Ridgepost Labs',
  CONTACT_EMAIL: 'RPL@ridgepost-labs.net',
  WEBSITE: 'https://ridgepost-labs.net',
  COPYRIGHT: 'Copyright © 2026 Ridgepost Labs',
  LICENSE: 'MIT',
  ENV_PREFIX: 'HAGGISTER',
  DEAL_EXTENSION: '.haggister',
  DEALS_FOLDER: 'deals',
  SETTINGS_FILE: 'settings.json',
  ICON_FILE: 'icon.png',
  TRAY_ICON_FILE: 'tray.png',
  TMP_PREFIX: 'haggister-tmp-',
  WINDOW_TITLE: 'Haggister',
  SHORT_NOTICE: 'It does simple math on the numbers you type. It is not legal or financial advice, and the decision is yours. It never listens or records.'
});

module.exports = NAMES;
