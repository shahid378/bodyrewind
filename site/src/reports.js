// Reads the CSV files that Garmin Connect on the web exports straight away:
// Activities.csv and the Sleep and Steps reports here, every other report in series.js.

import { parseCsv, number, clockSeconds, sleepHours, clockMinutes } from './csv.js';
import { parseDateColumn } from './dates.js';
import { readSeries } from './series.js';

const KM_PER_MILE = 1.609344;

/**
 * @param {string} text the CSV
 * @param {{today: number, miles?: boolean, name?: string}} options `today` settles dates with no year
 * @returns {{kind: string, workouts?: object[], nights?: object[], steps?: object[], series?: object[], lifts?: object}}
 */
export function readReport(text, { today, miles = false, name = '' }) {
  const table = parseCsv(text);
  const [header = [], ...rows] = table;
  const col = new Map();
  header.forEach((h, i) => { if (!col.has(h.toLowerCase())) col.set(h.toLowerCase(), i); });
  const has = (label) => col.has(label);
  const get = (row, label) => (has(label) ? row[col.get(label)] : undefined);

  if (has('activity type') && has('date') && has('time')) return activities(rows, get, { today, miles });
  const weeklySleep = has('avg score') || has('avg duration');
  if (!weeklySleep && (has('bedtime') || (has('score') && has('duration')))) return sleep(rows, get, today);
  // Intensity minutes also have an "Actual" column, next to a "Value" one.
  if ((has('actual') && !has('value')) || has('steps')) return steps(rows, get, today);
  return readSeries(table, { today, name });
}

function activities(rows, get, { today, miles }) {
  const days = parseDateColumn(rows.map((r) => get(r, 'date')), today);
  const workouts = [];
  rows.forEach((r, i) => {
    const seconds = clockSeconds(get(r, 'time'));
    if (days[i] == null || !seconds) return;
    const type = get(r, 'activity type').toLowerCase().replace(/[ /]+/g, '_');
    let distance = number(get(r, 'distance')) || 0;
    // Swims are listed in metres or yards. Everything else is in km or miles,
    // and the file does not say which.
    if (/swim/.test(type)) distance *= miles ? 0.0009144 : 0.001;
    else if (miles) distance *= KM_PER_MILE;
    workouts.push({
      day: days[i],
      start: clockMinutes(get(r, 'date').match(/(\d{1,2}:\d\d)(?::\d\d)?\s*([ap]m)?$/i)?.slice(1).filter(Boolean).join(' ')),
      type,
      hours: seconds / 3600,
      km: distance,
      reps: number(get(r, 'total reps')) || 0,
    });
  });
  return { kind: 'activities', workouts };
}

function sleep(rows, get, today) {
  // The date column is named after the report's zoom ("Sleep Score 4 Weeks"), so go by position.
  const days = parseDateColumn(rows.map((r) => r[0]), today);
  const nights = [];
  rows.forEach((r, i) => {
    const score = number(get(r, 'score'));
    const hours = sleepHours(get(r, 'duration'));
    if (days[i] == null || (score == null && !hours)) return;
    nights.push({
      day: days[i],
      score,
      hours,
      bed: clockMinutes(get(r, 'bedtime')),
      wake: clockMinutes(get(r, 'wake time')),
      restingHr: number(get(r, 'resting heart rate')),
      hrv: number(get(r, 'hrv status')),
    });
  });
  return { kind: 'sleep', nights };
}

function steps(rows, get, today) {
  const days = parseDateColumn(rows.map((r) => r[0]), today);
  const found = rows
    .map((r, i) => ({ day: days[i], steps: number(get(r, 'actual') ?? get(r, 'steps')) }))
    .filter((s) => s.day != null && s.steps > 0)
    .sort((a, b) => a.day - b.day);
  // At a wide zoom the report gives one total per week and still calls it a date.
  const weekly = found.length > 1 && found.every((s, i) => !i || (s.day - found[i - 1].day) % 7 === 0);
  return { kind: 'steps', steps: found.map((s) => ({ ...s, span: weekly ? 7 : 1 })) };
}
