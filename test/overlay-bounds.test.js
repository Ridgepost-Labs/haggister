'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildBounds } = require('../src/overlay-bounds');

const primary = { x: 0, y: 0, width: 1920, height: 1040 };

test('uses a visible fallback with no stored bounds', () => {
  const b = buildBounds(null, [primary], primary);
  assert.equal(b.width, 440);
  assert.equal(b.height, 720);
  assert.ok(b.x >= 0 && b.x + b.width <= primary.width);
  assert.ok(b.y >= 0 && b.y + b.height <= primary.height);
});

test('keeps stored bounds inside the display', () => {
  const stored = { x: 100, y: 100, width: 440, height: 700 };
  assert.deepEqual(buildBounds(stored, [primary], primary), stored);
  const clamped = buildBounds({ x: 1800, y: 900, width: 440, height: 700 }, [primary], primary);
  assert.equal(clamped.x + clamped.width, primary.width);
  assert.equal(clamped.y + clamped.height, primary.height);
});

test('moves back on screen when a monitor is removed', () => {
  const leftMonitor = { x: -1920, y: 0, width: 1920, height: 1040 };
  const stored = { x: -1500, y: 100, width: 440, height: 700 };
  assert.deepEqual(buildBounds(stored, [leftMonitor, primary], primary), stored);
  const afterRemoval = buildBounds(stored, [primary], primary);
  assert.ok(afterRemoval.x >= 0 && afterRemoval.x + afterRemoval.width <= primary.width);
  assert.ok(afterRemoval.y >= 0 && afterRemoval.y + afterRemoval.height <= primary.height);
});

test('falls back when almost none of the window is on screen and clamps oversized windows', () => {
  const off = buildBounds({ x: 5000, y: 5000, width: 440, height: 700 }, [primary], primary);
  assert.equal(off.width, 440);
  assert.ok(off.x + off.width <= primary.width);
  const huge = buildBounds({ x: 50, y: 50, width: 5000, height: 5000 }, [primary], primary);
  assert.equal(huge.width, primary.width);
  assert.equal(huge.height, primary.height);
});
