'use strict';

// Settings only: bounds, content protection and shortcut strings.
// No deal numbers, names, notes, or logs are stored here.
const fs = require('fs');
const path = require('path');
const NAMES = require('./names');

const DEFAULT_SHORTCUTS = Object.freeze({
  toggleOverlay: 'Ctrl+Alt+F5',
  typeTheir: 'Ctrl+Alt+F6',
  typeMine: 'Ctrl+Alt+F7',
  hideNow: 'Ctrl+Alt+F8'
});

function defaultSettings() {
  return {
    version: 1,
    contentProtection: true,
    shortcuts: { ...DEFAULT_SHORTCUTS },
    bounds: null
  };
}

function cleanBounds(value) {
  if (!value || typeof value !== 'object') return null;
  const keys = ['x', 'y', 'width', 'height'];
  if (!keys.every((key) => Number.isFinite(value[key]))) return null;
  if (value.width < 100 || value.height < 100) return null;
  return {
    x: Math.round(value.x),
    y: Math.round(value.y),
    width: Math.round(value.width),
    height: Math.round(value.height)
  };
}

function cleanShortcuts(value) {
  const result = { ...DEFAULT_SHORTCUTS };
  if (!value || typeof value !== 'object') return result;
  for (const key of Object.keys(DEFAULT_SHORTCUTS)) {
    if (typeof value[key] === 'string' && value[key].trim()) {
      result[key] = value[key].trim().slice(0, 80);
    }
  }
  return result;
}

function normalizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  return {
    version: 1,
    contentProtection: typeof raw.contentProtection === 'boolean' ? raw.contentProtection : true,
    shortcuts: cleanShortcuts(raw.shortcuts),
    bounds: cleanBounds(raw.bounds)
  };
}

class SettingsStore {
  constructor(directory, options = {}) {
    this.directory = directory;
    this.fs = options.fs || fs;
    this.path = options.path || path;
    this.file = this.path.join(directory, NAMES.SETTINGS_FILE);
  }

  load() {
    try {
      const raw = JSON.parse(this.fs.readFileSync(this.file, 'utf8'));
      return normalizeSettings(raw);
    } catch {
      return defaultSettings();
    }
  }

  patch(partial) {
    const current = this.load();
    const next = normalizeSettings({ ...current, ...(partial && typeof partial === 'object' ? partial : {}) });
    if (partial && typeof partial.shortcuts === 'object' && partial.shortcuts) {
      next.shortcuts = cleanShortcuts({ ...current.shortcuts, ...partial.shortcuts });
    }
    try {
      this.fs.mkdirSync(this.directory, { recursive: true });
      const temp = `${this.file}.tmp`;
      this.fs.writeFileSync(temp, JSON.stringify(next, null, 2), 'utf8');
      this.fs.renameSync(temp, this.file);
    } catch {
      // Settings failure should never stop the app or leak a deal.
    }
    return next;
  }
}

module.exports = {
  DEFAULT_SHORTCUTS,
  defaultSettings,
  normalizeSettings,
  cleanBounds,
  SettingsStore
};
