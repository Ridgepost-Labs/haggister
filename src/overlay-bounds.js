'use strict';

// Window placement rules adapted from an earlier Ridgepost Labs project (MIT).
// Pure so monitor-removal behavior can be tested without opening a window.
function buildBounds(stored, workAreas, primary) {
  const primaryArea = primary || (workAreas && workAreas.length ? workAreas[0] : { x: 0, y: 0, width: 1280, height: 800 });
  const areas = Array.isArray(workAreas) && workAreas.length ? workAreas : [primaryArea];
  const fallback = () => {
    const width = Math.min(440, Math.max(340, primaryArea.width - 32));
    const height = Math.min(720, Math.max(480, primaryArea.height - 64));
    return {
      width,
      height,
      x: primaryArea.x + primaryArea.width - width - 20,
      y: primaryArea.y + 24
    };
  };
  if (!stored || typeof stored !== 'object') return fallback();
  const fields = ['x', 'y', 'width', 'height'];
  if (!fields.every((key) => Number.isFinite(stored[key]))) return fallback();
  if (stored.width < 100 || stored.height < 100) return fallback();

  let best = null;
  let bestArea = 0;
  for (const area of areas) {
    const left = Math.max(stored.x, area.x);
    const top = Math.max(stored.y, area.y);
    const right = Math.min(stored.x + stored.width, area.x + area.width);
    const bottom = Math.min(stored.y + stored.height, area.y + area.height);
    const w = Math.max(0, right - left);
    const h = Math.max(0, bottom - top);
    if (w * h > bestArea) {
      bestArea = w * h;
      best = area;
    }
  }
  if (!best || bestArea < 80 * 80) return fallback();

  const width = Math.min(Math.max(stored.width, 300), best.width);
  const height = Math.min(Math.max(stored.height, 360), best.height);
  const x = Math.min(Math.max(stored.x, best.x), best.x + best.width - width);
  const y = Math.min(Math.max(stored.y, best.y), best.y + best.height - height);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height)
  };
}

module.exports = { buildBounds };
