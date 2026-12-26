'use strict';

const NAMES = require('./names');

const RESTART_MESSAGE = 'The window restarted. Offers that were not saved are gone.';
const QUIT_MESSAGE = 'The window crashed again within a minute.';
const QUIT_DETAIL = 'Quit and reopen the app to continue.';

function crashQuitDialogOptions() {
  return {
    type: 'warning',
    title: NAMES.APP_NAME,
    message: QUIT_MESSAGE,
    detail: QUIT_DETAIL,
    buttons: ['Quit'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  };
}

module.exports = { RESTART_MESSAGE, QUIT_MESSAGE, QUIT_DETAIL, crashQuitDialogOptions };
