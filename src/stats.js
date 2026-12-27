import { yearOf, monthOf, toDay } from './dates.js';
import { isTraining, sportOf } from './sports.js';

export const GOOD_SCORE = 80;   // where Garmin's own rating turns "Good"
export const GOOD_HOURS = 7;    // used for nights without a score

export const isGood = (n) => (n.score != null ? n.score >= GOOD_SCORE : n.hours >= GOOD_HOURS);

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const mean = (list) => (list.length ? sum(list, (x) => x) / list.length : null);
const most = (list, f) => list.reduce((best, x) => (best == null || f(x) > f(best) ? x : best), null);

/** The average of clock times: 23:30 and 00:30 average to midnight, not to noon. */
export function meanClock(minutes) {
  if (!minutes.length) return null;
  const angle = (m) => (m / 1440) * 2 * Math.PI;
  const a = Math.atan2(sum(minutes, (m) => Math.sin(angle(m))), sum(minutes, (m) => Math.cos(angle(m))));
  return Math.round(((a / (2 * Math.PI)) * 1440 + 1440) % 1440) % 1440;
}

/** Longest run of consecutive days, as {days, from}. */
export function longestStreak(days) {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  let best = { days: 0, from: null }, from = null, last = null;
  for (const d of sorted) {
    if (last == null || d !== last + 1) from = d;
    if (d - from + 1 > best.days) best = { days: d - from + 1, from };
    last = d;
  }
  return best;
}

export function yearsIn({ workouts, nights, steps, series = [], lifts = [] }) {
  const others = [...series.flatMap((s) => s.points.filter((p) => p.value !== 0)), ...lifts.flatMap((l) => l.rows)];
  return [...new Set([...workouts, ...nights, ...steps, ...others].map((x) => yearOf(x.day)))].sort((a, b) => b - a);
}

export function summarize(data, year) {
  const inYear = (x) => yearOf(x.day) === year;
  const all = data.workouts.filter(inYear);
  const workouts = all.filter((w) => isTraining(w.type));
  const nights = data.nights.filter(inYear);
  const steps = data.steps.filter(inYear);
  const good = nights.filter(isGood), rough = nights.filter((n) => !isGood(n));
  const scored = nights.filter((n) => n.score != null);

  const sports = new Map();
  for (const w of workouts) {
    const name = sportOf(w.type);
    const s = sports.get(name) ?? { name, count: 0, hours: 0, km: 0, reps: 0 };
    s.count++; s.hours += w.hours; s.km += w.km; s.reps += w.reps;
    sports.set(name, s);
  }

  // A night is filed under the morning after, so it follows the workouts of the day before.
  const active = new Set(workouts.map((w) => w.day));
  const after = scored.filter((n) => active.has(n.day - 1)).map((n) => n.score);
  const rest = scored.filter((n) => !active.has(n.day - 1)).map((n) => n.score);

  // A weekly total can start before the watch was first worn, so single days go first.
  const single = [...workouts, ...nights, ...steps.filter((x) => x.span === 1)];
  const main = single.length ? single : steps;
  // Other reports only set the dates when there is nothing else. They often cover a full year.
  const everything = main.length ? main : (data.series ?? []).flatMap((x) => x.points).filter(inYear).map((p) => ({ day: p.day, span: p.period }));
  const hr = nights.filter((n) => n.restingHr);
  return {
    year,
    first: everything.length ? Math.min(...everything.map((x) => x.day)) : null,
    last: everything.length ? Math.min(toDay(year, 12, 31), Math.max(...everything.map((x) => x.day + (x.span ?? 1) - 1))) : null,
    workouts: {
      list: workouts,
      skipped: all.length - workouts.length,
      count: workouts.length,
      hours: sum(workouts, (w) => w.hours),
      days: active.size,
      sports: [...sports.values()].sort((a, b) => b.hours - a.hours),
      longest: most(workouts, (w) => w.hours),
      streak: longestStreak([...active]),
    },
    sleep: {
      list: nights,
      count: nights.length,
      good: good.length,
      rough: rough.length,
      byHours: nights.length - scored.length,
      hours: mean(nights.filter((n) => n.hours).map((n) => n.hours)),
      score: mean(scored.map((n) => n.score)),
      goodStreak: longestStreak(good.map((n) => n.day)),
      roughStreak: longestStreak(rough.map((n) => n.day)),
      best: most(scored, (n) => n.score),
      worst: most(scored, (n) => -n.score),
      bedtime: meanClock(nights.filter((n) => n.bed != null).map((n) => n.bed)),
      wake: meanClock(nights.filter((n) => n.wake != null).map((n) => n.wake)),
      // Fewer than ten nights on either side says nothing.
      effect: after.length >= 10 && rest.length >= 10
        ? { after: mean(after), rest: mean(rest), afterNights: after.length, restNights: rest.length } : null,
    },
    steps: { total: sum(steps, (s) => s.steps), best: most(steps.filter((s) => s.span === 1), (s) => s.steps) },
    restingHr: most(hr, (n) => -n.restingHr),
    months: Array.from({ length: 12 }, (_, m) => {
      const here = nights.filter((n) => monthOf(n.day) === m);
      return {
        hours: sum(workouts.filter((w) => monthOf(w.day) === m), (w) => w.hours),
        workouts: workouts.filter((w) => monthOf(w.day) === m).length,
        nights: here.length,
        good: here.filter(isGood).length,
      };
    }),
  };
}
