import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, longestStreak, meanClock, isGood } from '../site/src/stats.js';
import { sportOf } from '../site/src/sports.js';
import { demoData } from '../site/src/demo.js';
import { headline, cardFigures } from '../site/src/card.js';
import { toDay } from '../site/src/dates.js';

const day = (m, d) => toDay(2026, m, d);

test('streaks need consecutive days and ignore repeats', () => {
  assert.deepEqual(longestStreak([5, 1, 2, 2, 3, 9]), { days: 3, from: 1 });
  assert.equal(longestStreak([]).days, 0);
});
test('clock times average around midnight', () => {
  assert.equal(meanClock([1410, 30]), 0);
  assert.equal(meanClock([1380, 1420]), 1400);
  assert.equal(meanClock([]), null);
});
test('80 is a good score, and hours decide only without one', () => {
  assert.deepEqual([{ score: 80, hours: 5 }, { score: 79, hours: 9 }, { score: null, hours: 7 }, { score: null, hours: 6.9 }].map(isGood), [true, false, true, false]);
});
test('sports are grouped', () => {
  assert.deepEqual(['treadmill_running', 'road_biking', 'strength_training', 'lap_swimming', 'hiit', 'hiking', 'padel'].map(sportOf),
    ['Running', 'Cycling', 'Gym', 'Swimming', 'Cardio and HIIT', 'Walking and hiking', 'Other sports']);
});
test('motorbikes are not workouts and other years stay out', () => {
  const w = (d, type) => ({ day: d, type, hours: 1, km: 10, reps: 0, start: 600 });
  const s = summarize({ workouts: [w(day(5, 1), 'running'), w(day(5, 2), 'motorcycling'), w(toDay(2025, 5, 1), 'running')], nights: [], steps: [] }, 2026);
  assert.deepEqual([s.workouts.count, s.workouts.skipped, s.sleep.count, s.sleep.effect], [1, 1, 0, null]);
  assert.deepEqual(headline(s), ['1 workout.', '1 hour.']);
});
test('the numbers of the sample year add up', () => {
  const s = summarize(demoData(), 2026);
  assert.equal(s.sleep.good + s.sleep.rough, s.sleep.count);
  assert.equal(s.months.reduce((n, m) => n + m.workouts, 0), s.workouts.count);
  assert.equal(s.months.reduce((n, m) => n + m.good, 0), s.sleep.good);
  assert.ok(Math.abs(s.workouts.sports.reduce((n, x) => n + x.hours, 0) - s.workouts.hours) < 1e-6);
  assert.equal(s.sleep.effect.afterNights + s.sleep.effect.restNights, s.sleep.count);
  assert.equal(cardFigures(s, {}).length, 6);
});
