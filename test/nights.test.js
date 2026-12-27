import test from 'node:test';
import assert from 'node:assert/strict';
import { layout } from '../site/src/nights.js';
import { summarize } from '../site/src/stats.js';
import { toDay } from '../site/src/dates.js';

const box = { x: 0, y: 0, w: 1000, h: 400 };
const year = (days, bed = 1400, wake = 420) => summarize({
  nights: days.map((day) => ({ day, score: 80, hours: 7, bed, wake })), workouts: [], steps: [],
}, 2026);

test('the picture spans whole months with data, at least three', () => {
  let g = layout(year([toDay(2026, 5, 30), toDay(2026, 12, 26)]), box);
  assert.deepEqual([g.start, g.days], [toDay(2026, 5, 1), 245]);
  g = layout(year([toDay(2026, 1, 4)]), box);
  assert.deepEqual([g.start, g.days], [toDay(2026, 1, 1), 90]);
  g = layout(year([toDay(2026, 12, 31)]), box);
  assert.equal(g.start + g.days, toDay(2027, 1, 1));
});
test('nights run downwards through midnight, and a morning bedtime stays in order', () => {
  const [night] = layout(year([toDay(2026, 6, 1)]), box).nights;
  assert.equal(night.to - night.from, 460);
  const [late] = layout(year([toDay(2026, 6, 1)], 554, 604), box).nights;
  assert.equal(late.to - late.from, 50);
});
