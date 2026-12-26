'use strict';

function sameLocalDay(a, b) {
  const left = new Date(a);
  const right = new Date(b);
  return left.getFullYear() === right.getFullYear()
    && left.getMonth() === right.getMonth()
    && left.getDate() === right.getDate();
}

function formatWhen(at, now = Date.now()) {
  try {
    if (at === null || at === undefined || at === '') return '';
    const stamp = Number(at);
    if (!Number.isFinite(stamp)) return '';
    const date = new Date(stamp);
    if (Number.isNaN(date.getTime())) return '';
    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (sameLocalDay(stamp, now)) return time;
    const day = date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
    return `${day}, ${time}`;
  } catch {
    return '';
  }
}

module.exports = { formatWhen, sameLocalDay };
