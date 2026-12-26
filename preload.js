'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const allowedEvents = new Set(['command', 'settings', 'shortcuts']);

contextBridge.exposeInMainWorld('desktopApi', {
  getState: () => ipcRenderer.invoke('app:state'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  setUnsaved: (flag) => ipcRenderer.invoke('unsaved:set', Boolean(flag)),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  saveDeal: (deal) => ipcRenderer.invoke('deal:save', deal),
  listDeals: () => ipcRenderer.invoke('deal:list'),
  openDeal: (id) => ipcRenderer.invoke('deal:open', { id: String(id || '') }),
  deleteDeal: (id) => ipcRenderer.invoke('deal:delete', { id: String(id || '') }),
  copyText: (text) => ipcRenderer.invoke('clipboard:copy', { text: String(text || '') }),
  onEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => {
      if (!payload || typeof payload.type !== 'string') return;
      if (!allowedEvents.has(payload.type)) return;
      callback(payload);
    };
    ipcRenderer.on('app:event', listener);
    return () => ipcRenderer.removeListener('app:event', listener);
  }
});
