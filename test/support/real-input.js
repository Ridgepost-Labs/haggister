'use strict';

// Hidden-window helpers that send real mouse, wheel and key events through CDP.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class RealInput {
  constructor(win) {
    this.win = win;
    this.wc = win.webContents;
    if (!this.wc.debugger.isAttached()) this.wc.debugger.attach('1.3');
  }

  async send(method, params) {
    return this.wc.debugger.sendCommand(method, params);
  }

  async js(code) {
    return this.wc.executeJavaScript(code, true);
  }

  async rect(selector) {
    return this.js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: r.left, top: r.top, right: r.right, bottom: r.bottom,
        width: r.width, height: r.height,
        innerWidth: window.innerWidth, innerHeight: window.innerHeight
      };
    })()`);
  }

  async mouseClick(x, y, options = {}) {
    if (options.move !== false) {
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    }
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(15);
  }

  async wheel(x, y, deltaY) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY });
    await sleep(25);
  }

  contentCenter() {
    return this.rect('#content').then((r) => ({
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      width: r.width,
      height: r.height,
      innerWidth: r.innerWidth,
      innerHeight: r.innerHeight
    }));
  }

  async wheelContent(deltaY) {
    const c = await this.contentCenter();
    await this.wheel(c.x, c.y, deltaY);
  }

  async scrollContentToTop() {
    for (let i = 0; i < 30; i += 1) {
      const before = await this.js("document.getElementById('content').scrollTop");
      if (before <= 0) break;
      await this.wheelContent(-3000);
      const after = await this.js("document.getElementById('content').scrollTop");
      if (after === before) break;
    }
  }

  async scrollContentToEnd() {
    for (let i = 0; i < 40; i += 1) {
      const info = await this.js("(() => { const c = document.getElementById('content'); return { top: c.scrollTop, max: Math.max(0, c.scrollHeight - c.clientHeight) }; })()");
      if (info.top >= info.max - 0.5) break;
      await this.wheelContent(3000);
      const after = await this.js("document.getElementById('content').scrollTop");
      if (after === info.top) break;
    }
  }

  async ensureVisible(selector) {
    let previous = null;
    for (let i = 0; i < 80; i += 1) {
      const r = await this.rect(selector);
      if (!r) throw new Error(`Missing element: ${selector}`);
      const inside = r.top >= 0 && r.bottom <= r.innerHeight && r.left >= 0 && r.right <= r.innerWidth;
      if (inside) {
        // Wait for two matching positions instead of a fixed pause after scrolling.
        if (previous && previous.top === r.top && previous.left === r.left
          && previous.width === r.width && previous.height === r.height) return;
        previous = r;
        await sleep(8);
        continue;
      }
      previous = null;
      const c = await this.contentCenter();
      if (r.top < 0) await this.wheel(c.x, c.y, -Math.max(140, c.height * 0.65));
      else if (r.bottom > r.innerHeight) await this.wheel(c.x, c.y, Math.max(140, c.height * 0.65));
      else if (r.left < 0) throw new Error(`Element is off-screen horizontally: ${selector}`);
      else await this.wheel(c.x, c.y, Math.max(140, c.height * 0.65));
    }
    throw new Error(`Could not bring into view: ${selector}`);
  }

  async hitTest(selector, x, y) {
    // Find the element under a point without a slow hover round trip; clicks
    // themselves are still real CDP mousePressed/mouseReleased events.
    return this.js(`(() => {
      const target = document.elementFromPoint(${Number(x)}, ${Number(y)});
      const el = document.querySelector(${JSON.stringify(selector)});
      let name = target ? (target.id || target.className || target.tagName) : null;
      if (target && target.closest) {
        const section = target.closest('section');
        if (section && section.id) name = String(name) + '#' + section.id;
      }
      return { match: Boolean(target && el && (target === el || el.contains(target))), target: String(name || '') };
    })()`);
  }

  async hoverMatches(selector, x, y) {
    return (await this.hitTest(selector, x, y)).match;
  }

  async click(selector, options = {}) {
    if (options.scroll !== false) await this.ensureVisible(selector);
    const r = await this.rect(selector);
    if (!r) throw new Error(`Missing element: ${selector}`);
    if (r.left < 0 || r.right > r.innerWidth || r.top < 0 || r.bottom > r.innerHeight) {
      throw new Error(`Element is not fully visible for click: ${selector}`);
    }
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    let clickX = x;
    let clickY = y;
    const normal = await this.hitTest(selector, x, y);
    if (!normal.match) {
      // Hidden offscreen windows can map points in document space after scrolling.
      const scroll = await this.js("(() => { const c = document.getElementById('content'); return c ? { top: c.scrollTop, left: c.scrollLeft } : { top: 0, left: 0 }; })()");
      const alt = await this.hitTest(selector, x + scroll.left, y + scroll.top);
      if (alt.match) {
        clickX = x + scroll.left;
        clickY = y + scroll.top;
      } else {
        throw new Error(`Mouse hit test did not reach ${selector}: normal=${normal.target} alt=${alt.target} scrollTop=${scroll.top}`);
      }
    }
    await this.mouseClick(clickX, clickY, { move: false });
  }

  async pressEnter({ repeat = false } = {}) {
    const params = {
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
      autoRepeat: Boolean(repeat),
      text: '\r',
      unmodifiedText: '\r'
    };
    await this.send('Input.dispatchKeyEvent', params);
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13
    });
    await sleep(20);
  }

  async pressEscape() {
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27
    });
    await sleep(20);
  }

  async pressTab() {
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
      nativeVirtualKeyCode: 9
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
      nativeVirtualKeyCode: 9
    });
    await sleep(15);
  }

  async typeText(text) {
    await this.send('Input.insertText', { text: String(text) });
    await sleep(15);
  }

  async typeInto(selector, text) {
    await this.click(selector);
    await this.typeText(text);
  }

  async keyPress(key, code, vk, modifiers = 0) {
    const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
    await this.send('Input.dispatchKeyEvent', { ...base, type: 'keyDown' });
    await this.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
    await sleep(15);
  }

  async clear(selector) {
    await this.click(selector);
    await this.keyPress('a', 'KeyA', 65, 2);
    await this.keyPress('Backspace', 'Backspace', 8, 0);
  }

  async blur() {
    await this.js("document.activeElement && document.activeElement.blur && document.activeElement.blur()");
  }
}

module.exports = { RealInput, sleep };