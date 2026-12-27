// One stat as a small line chart. Hovering or touching reads single values.

import { date, duration, monthName } from './format.js';
import { monthOf } from './dates.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 340, H = 90, PAD = 6;
const svg = (tag, attrs) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const div = (tag, text, className = '') => Object.assign(document.createElement(tag), { textContent: text, className });

export function show(value, unit) {
  if (unit === 'hours') return duration(value);
  if (unit.startsWith('min')) {
    const s = Math.round(value * 60);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${unit.slice(3)}`;
  }
  const digits = Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 10 ? 1 : 2;
  const text = value.toLocaleString('en-US', { maximumFractionDigits: digits });
  return unit === '%' ? `${text}%` : `${text}${unit && ` ${unit}`}`;
}
const when = (p) => (p.period === 30 ? monthName(monthOf(p.day)) : p.period === 7 ? `week of ${date(p.day)}` : date(p.day));

/** A 7 day average, so a year of single days reads as a line and not as noise. */
export function smooth(points) {
  return points.map((p) => {
    const near = points.filter((q) => Math.abs(q.day - p.day) <= 3);
    return { ...p, value: near.reduce((n, q) => n + q.value, 0) / near.length };
  });
}

/** Lines break where data is missing for more than two rows. */
function path(points, x, y) {
  return points.map((p, i) => {
    const last = points[i - 1];
    const gap = !last || p.day - last.day > Math.max(last.period, p.period) * 2.5;
    return `${gap ? 'M' : 'L'}${x(p).toFixed(1)} ${y(p.value).toFixed(1)}`;
  }).join('');
}

export function trendCard({ label, unit, points, adds }, from, to) {
  const card = div('div', '', 'trend');
  const values = points.map((p) => p.value);
  const low = Math.min(...values), high = Math.max(...values);
  const total = values.reduce((a, b) => a + b, 0);
  const average = points.reduce((n, p) => n + p.value * p.period, 0) / points.reduce((n, p) => n + p.period, 0);
  const at = (v) => points.find((p) => p.value === v);
  card.append(div('h3', label), div('p', show(adds ? total : average, unit), 'big'));

  if (points.length < 3 || low === high) {
    const last = points.at(-1);
    card.append(div('p', low === high ? when(last) : `${show(points[0].value, unit)}, ${when(points[0])}, then ${show(last.value, unit)}, ${when(last)}`, 'note'));
    return card;
  }
  const rest = `${adds ? 'In total' : 'On average'}. Low ${show(low, unit)}, ${when(at(low))}. High ${show(high, unit)}, ${when(at(high))}.`;
  const note = div('p', rest, 'note');

  const x = (p) => PAD + ((p.day + (p.period - 1) / 2 - from) / Math.max(1, to - from)) * (W - 2 * PAD);
  const base = adds ? 0 : low;
  const y = (v) => H - PAD - ((v - base) / (high - base)) * (H - 2 * PAD);
  const plot = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${label}: ${rest}` });
  plot.append(svg('line', { x1: 0, x2: W, y1: H - 1, y2: H - 1, class: 'base' }));
  const daily = points.filter((p) => p.period === 1).length > 45;
  if (daily) plot.append(svg('path', { d: path(points, x, y), class: 'raw' }));
  plot.append(svg('path', { d: path(daily ? smooth(points) : points, x, y), class: 'line' }));
  // A lone point between gaps has no line to sit on.
  if (points.length < 14) plot.append(...points.map((p) => svg('circle', { cx: x(p), cy: y(p.value), r: 3.5, class: 'dot' })));
  const cursor = svg('circle', { r: 5, class: 'cursor', visibility: 'hidden' });
  plot.append(cursor);

  plot.addEventListener('pointermove', (e) => {
    const r = plot.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    const p = points.reduce((best, q) => (Math.abs(x(q) - px) < Math.abs(x(best) - px) ? q : best));
    cursor.setAttribute('cx', x(p)); cursor.setAttribute('cy', y(p.value)); cursor.setAttribute('visibility', 'visible');
    note.textContent = `${show(p.value, unit)}, ${when(p)}`;
  });
  plot.addEventListener('pointerleave', () => { cursor.setAttribute('visibility', 'hidden'); note.textContent = rest; });
  card.append(plot, note);
  return card;
}
