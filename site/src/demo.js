// A made-up year. Nobody's real data, and the same on every visit.
import { toDay, isoOf } from './dates.js';

export function demoData(year = 2026) {
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const wobble = () => rnd() + rnd() + rnd() - 1.5;
  const workouts = [], nights = [], steps = [];
  const series = [['HRV, 7-day average', 'ms'], ['Stress', ''], ['Body Battery, daily high', ''], ['VO₂ Max', '']]
    .map(([label, unit]) => ({ label, unit, adds: false, sport: '', points: [] }));
  const first = toDay(year, 1, 1), last = toDay(year, 12, 20);
  let trained = false;

  for (let day = first; day <= last; day++) {
    const n = day - first, weekday = (day + 4) % 7;   // 0 is Sunday
    const weekend = weekday === 6 || weekday === 0;
    const holiday = n > 208 && n < 223, deadline = n > 292 && n < 316, sick = n > 60 && n < 67;

    if (rnd() > 0.03) {
      const bed = Math.round(1395 + wobble() * 55 + (weekend ? 70 : 0) + (holiday ? 60 : 0) + (deadline ? 125 : 0) - (trained ? 18 : 0));
      const hours = Math.max(3.4, 7.5 + wobble() * 1.1 + (weekend ? 0.6 : 0) + (holiday ? 0.7 : 0) - (deadline ? 1.9 : 0));
      const score = Math.round(Math.min(97, Math.max(22, 79 + (hours - 7.4) * 11 + wobble() * 13 + (trained ? 4 : 0) - (sick ? 24 : 0))));
      nights.push({
        day, score, hours, bed: bed % 1440, wake: Math.round(bed + hours * 60 + 22) % 1440,
        restingHr: Math.round(54 - n / 70 + wobble() * 3 + (sick ? 8 : 0) + (deadline ? 3 : 0)),
      });
    }

    const add = (type, hours, km, start, reps = 0) => workouts.push({ day, start, type, hours, km, reps });
    trained = !sick && rnd() > (deadline ? 0.85 : 0.42);
    if (trained) {
      const pick = rnd();
      if (weekday === 0 && pick < 0.6) { const h = 1.1 + rnd() * 1.1; add('running', h, h * 10.4, 500); }
      else if (weekday === 6 && pick < 0.65) { const h = 1.5 + rnd() * 2; add('road_biking', h, h * 25.5, 560); }
      else if (pick < 0.42) { const h = 0.5 + rnd() * 0.5; add('running', h, h * 10.8, 1090); }
      else if (pick < 0.86) add('strength_training', 0.8 + rnd() * 0.5, 0, 1110, 120 + Math.round(rnd() * 130));
      else { const h = 0.5 + rnd() * 0.3; add('lap_swimming', h, h * 2.3, 430); }
    }
    const strain = (deadline ? 1 : 0) + (sick ? 1.4 : 0) - (holiday ? 0.6 : 0);
    const add1 = (i, value, period = 1) => series[i].points.push({ day, period, value: Math.round(value * 10) / 10 });
    add1(0, Math.round(58 + n / 50 - strain * 9 + wobble() * 1.5));
    if (n % 7 === 0) add1(1, Math.round(29 + strain * 11 + wobble() * 3), 7);
    add1(2, Math.round(Math.min(100, 82 - strain * 24 + wobble() * 11)));
    if (isoOf(day).endsWith('-01')) add1(3, 43 + n / 110 - strain * 0.4, 30);
    steps.push({ day, span: 1, steps: Math.round(6200 + rnd() * 4800 + (trained ? 3100 : 0) + (holiday ? 5200 : 0)) });
  }
  return { workouts, nights, steps, series, lifts: [], problems: [], csvActivities: false };
}
