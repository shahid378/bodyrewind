// Draws the picture: every night hangs as a bar from bedtime to wake-up,
// and every day's training stands below it. The page and the share card both use it.

import { toDay, monthOf } from './dates.js';
import { monthName, clock } from './format.js';
import { isGood } from './stats.js';

export const COLORS = { ground: '#131b52', line: '#35407f', soft: '#b3bce6', text: '#ffffff', good: '#3f97e6', rough: '#f2604f', work: '#ffffff' };
export const FONT = '"Familjen Grotesk", system-ui, sans-serif';

const NOON = 720;
const sinceNoon = (m) => (m - NOON + 1440) % 1440;
const quantile = (sorted, q) => sorted[Math.round((sorted.length - 1) * q)];

/** Where everything goes, in CSS pixels. */
export function layout(summary, box, { small = 12 } = {}) {
  const { x, y, w, h } = box;
  // Whole months only. A watch bought in June shouldn't leave half the picture empty.
  const lastMonth = summary.last == null ? 11 : Math.max(2, monthOf(summary.last));
  const firstMonth = summary.first == null ? 0 : Math.min(monthOf(summary.first), lastMonth - 2);
  const start = toDay(summary.year, firstMonth + 1, 1);
  const days = toDay(summary.year, lastMonth + 2, 1) - start;
  const nights = summary.sleep.list.filter((n) => n.bed != null && n.wake != null).map((n) => {
    const from = sinceNoon(n.bed);
    let to = sinceNoon(n.wake);
    if (to <= from) to += 1440;
    return { n, from, to };
  });
  const hours = new Map();
  for (const k of summary.workouts.list) hours.set(k.day, (hours.get(k.day) ?? 0) + k.hours);

  const gutter = small * 4.6, monthRow = small * 2;
  const workH = hours.size ? (nights.length ? (h - monthRow) * 0.24 : h - monthRow) : 0;
  const sleepH = nights.length ? h - monthRow - workH : 0;

  // A single 9 AM bedtime shouldn't squash the other 364 nights, so the far 1% is cut at the edge.
  const froms = nights.map((b) => b.from).sort((a, b) => a - b), tos = nights.map((b) => b.to).sort((a, b) => a - b);
  const lo = nights.length ? Math.floor(quantile(froms, 0.01) / 60) * 60 : 0;
  const hi = nights.length ? Math.ceil(quantile(tos, 0.99) / 60) * 60 : 1;
  const step = (w - gutter) / days;
  return {
    box, small, start, days, nights, hours, gutter, firstMonth, lastMonth, year: summary.year, monthRow, workH, sleepH, lo, hi, step,
    peak: Math.max(1, quantile([...hours.values()].sort((a, b) => a - b), 0.98) ?? 1),
    xOf: (day) => x + gutter + (day - start) * step,
    yOf: (m) => y + ((Math.min(hi, Math.max(lo, m)) - lo) / (hi - lo)) * sleepH,
    workTop: y + sleepH + monthRow,
  };
}

export function draw(ctx, g, { h24 = false, active = null } = {}) {
  const { x, y, w } = g.box;
  const right = x + w;
  ctx.save();
  ctx.font = `500 ${g.small}px ${FONT}`;
  ctx.textBaseline = 'middle';

  if (g.sleepH) {
    const every = g.hi - g.lo > 960 ? 240 : 180;
    for (let m = Math.ceil(g.lo / every) * every; m <= g.hi; m += every) {
      const ly = Math.round(g.yOf(m)) + 0.5;
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + g.gutter, ly); ctx.lineTo(right, ly); ctx.stroke();
      ctx.fillStyle = COLORS.soft;
      const at = (m + NOON) % 1440;
      ctx.fillText(h24 ? clock(at, true) : `${(at / 60) % 12 || 12} ${at < 720 ? 'AM' : 'PM'}`, x, Math.max(y + g.small / 2, ly));
    }
  }

  const bar = Math.max(1, Math.min(g.small, g.step * 0.74));
  for (const { n, from, to } of g.nights) {
    const top = g.yOf(from), bottom = Math.max(top + 2, g.yOf(to));
    ctx.globalAlpha = active == null || active === n.day ? 1 : 0.45;
    ctx.fillStyle = isGood(n) ? COLORS.good : COLORS.rough;
    ctx.beginPath();
    ctx.roundRect(g.xOf(n.day), top === bottom - 2 ? top - 2 : top, bar, bottom - top, Math.min(bar / 2, 4));
    ctx.fill();
  }

  if (g.workH) {
    ctx.fillStyle = COLORS.work;
    for (const [day, hours] of g.hours) {
      ctx.globalAlpha = active == null || active === day ? 1 : 0.45;
      const height = Math.max(3, Math.min(1, hours / g.peak) * (g.workH - 2));
      ctx.beginPath();
      ctx.roundRect(g.xOf(day), g.workTop, bar, height, [0, 0, Math.min(bar / 2, 4), Math.min(bar / 2, 4)]);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Months sit between the two halves. Narrow screens get every other one.
  ctx.fillStyle = COLORS.soft;
  const skip = g.step * 30 < g.small * 2.6 ? 2 : 1;
  for (let m = g.firstMonth; m <= g.lastMonth; m += skip) {
    ctx.fillText(monthName(m), g.xOf(toDay(g.year, m + 1, 1)), g.workTop - g.monthRow / 2);
  }
  if (g.workH) ctx.fillText('Training', x, g.workTop + g.small / 2 + 1);
  ctx.restore();
}
