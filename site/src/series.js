// Turns any Garmin Connect report into charts. Garmin has dozens of report layouts, so
// this reads structure rather than a list of known files: a column of dates, and one or
// more columns of numbers. A new or renamed report works without a code change.

import { parseDateColumn, yearOf, isoOf } from './dates.js';
import { isTraining } from './sports.js';

const GROUPS = [
  ['Sleep', /sleep/i],
  ['Heart and recovery', /resting heart|hrv|body battery|stress|respiration|pulse ox/i],
  ['Fitness', /vo.? ?max|endurance|hill score|fitness age|threshold|ftp|elevation|acclimat|readiness|training load/i],
  ['Every day', /step|calorie|intensity|floor|total |number of|ascent|hydration/i],
  ['Body', /weight|bmi|body fat|muscle|bone|body water/i],
  ['Training detail', /pace|speed|cadence|stride|ground contact|vertical|heart rate|power/i],
];
export const groupOf = (label) => GROUPS.find(([, re]) => re.test(label))?.[0] ?? 'Other reports';

// Column names that only make sense next to their file, spelled out.
const LABELS = {
  'overnight hrv': 'HRV, overnight', '7d avg': 'HRV, 7-day average', 'spo₂': 'Pulse Ox', 'daily high': 'Body Battery, daily high', 'daily low': 'Body Battery, daily low',
  'cycling watts': 'Cycling threshold power (FTP)', 'cross country skiing watts': 'Skiing threshold power (FTP)',
  'avg score': 'Sleep score', 'avg duration': 'Time asleep', 'climbed floors': 'Floors climbed',
};
// Targets, places, and sums of columns that are already shown.
const SKIP = /^(baseline|elevation|goal|change|total|resting calories|descended floors|avg quality|avg sleep need|avg bedtime|avg wake time|favorite)$/i;
const TARGET = /calories remaining/i;
const SPORT = /^(running|cycling|swimming|walking|hiking|strength training|breathwork|yoga|cardio|hiit|rowing|treadmill running|multisport|other)$/i;

// Added up over a week rather than averaged, so days and weeks can't share a chart.
const ADDS_UP = /step|calorie|intensity|floor|^total|number of|ascent|hydration/i;

/** One table cell as a number and its unit, or null. "6:30" is minutes, "1:02:30" hours. */
export function readCell(cell) {
  const text = (cell ?? '').replace(/^'/, '').replace(/"/g, '').trim();
  let m = text.match(/^(\d+):(\d\d):(\d\d)(?:\.\d+)?(?:\s*h:m:s)?$/);
  if (m) return { value: +m[1] + m[2] / 60 + m[3] / 3600, unit: 'hours' };
  m = text.match(/^(\d+):(\d\d)(?:\.\d+)?\s*(\/.+)?$/);
  if (m) return { value: +m[1] + m[2] / 60, unit: `min${m[3] ? ` ${m[3]}` : ''}` };
  m = text.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?$/);
  if (m && (m[1] || m[2])) return { value: (+m[1] || 0) + (+m[2] || 0) / 60, unit: 'hours' };
  m = text.match(/^([+-]?\d[\d,]*(?:\.\d+)?|[+-]?\.\d+)([^\d]*)$/);
  return m ? { value: parseFloat(m[1].replace(/,/g, '')), unit: m[2].trim() } : null;
}

/** "Garmin 1 Year - Health Stats - Stress (1).csv" -> "Health Stats, Stress" */
export const nameHint = (file) => file.split('/').pop().replace(/\.csv$/i, '').replace(/\(\d+\)/g, '')
  .split(/\s+-\s+|_/).map((p) => p.trim())
  .filter((p) => p && !/^(garmin( connect)?|(garmin )?(\d+|one) (year|weeks?|months?|days?)|[a-z]{3,9} \d{1,2}(,? \d{4})?|\d[\d-]*)$/i.test(p))
  .map((p) => p.replace(/^garmin /i, '')).join(', ');

// A column can be called anything, even "constructor", which every object answers to.
const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);
const isEmpty = (cell) => !cell || /^-+$/.test(cell);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/** How much time each row stands for, from the gaps between rows: 1, 7 or 30 days. */
function periodOf(days, texts) {
  if (texts.some((t) => /^[a-z]{3,9}\.? \d{4}$/i.test(t))) return 30;
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((d, i) => d - sorted[i]).sort((a, b) => a - b);
  const typical = gaps[Math.floor(gaps.length / 2)] ?? 1;
  // Gaps in between are occasional readings, such as weigh-ins.
  return typical >= 27 ? 30 : typical >= 6 && typical <= 8 ? 7 : 1;
}

/**
 * @param {string[][]} rows a parsed CSV
 * @param {{today: number, name?: string}} options
 * @returns {{kind: 'series', series: object[]} | {kind: 'lifts', lifts: object} | {kind: 'undated' | 'target'}}
 */
export function readSeries(rows, { today, name = '' }) {
  let title = '';
  // The weight report puts the date on a line of its own above that day's weigh-ins.
  if (rows[0]?.[0] === 'Time' && rows[0].length > 1) rows = foldDates(rows);
  else if (rows.length > 2 && rows[0][0] && rows[0].slice(1).every((c) => !c)) {
    title = rows[0][0];
    rows = rows.slice(1);
  }
  const [header = [], ...body] = rows;
  const texts = body.map((r) => (r[0] ?? '').trim());
  const days = parseDateColumn(texts, today);
  const dated = days.filter((d) => d != null).length;
  if (!dated || dated < texts.length * 0.6) return { kind: 'undated' };

  const hint = nameHint(name);
  const typeCol = header.findIndex((h) => /^activity type$/i.test(h));
  if (typeCol > 0 && header.some((h) => /^reps$/i.test(h))) return lifts(header, body, days, typeCol, hint);

  if (TARGET.test(title)) return { kind: 'target' };
  const known = days.filter((d) => d != null);
  // One row on the first of a month is a monthly report with little in it.
  const period = known.length === 1 && isoOf(known[0]).endsWith('-01') ? 30 : periodOf(known, texts);
  const sport = hint.split(', ').find((p) => SPORT.test(p)) ?? '';
  const width = Math.max(...rows.map((r) => r.length));
  // Next to "Actual", the "Value" column is the goal.
  const valueCol = header.some((h) => /^actual$/i.test(h)) ? -1 : header.findIndex((h) => /^value$/i.test(h));
  const series = [];
  for (let c = 1; c < width; c++) {
    if (c === typeCol || (valueCol > 0 ? c !== valueCol : /^value$/i.test(header[c] ?? '')) || SKIP.test(header[c] ?? '')) continue;
    const cells = body.map((r) => (isEmpty(r[c]) ? null : readCell(r[c])));
    const filled = body.filter((r) => !isEmpty(r[c])).length;
    const numeric = cells.filter(Boolean);
    if (!numeric.length || numeric.length < filled * 0.6) continue;

    const column = c === valueCol ? '' : (header[c] ?? '');
    let label = own(LABELS, column.toLowerCase()) ?? column;
    if (!label || /^actual$/i.test(label) || (title && width === 2)) label = title || hint || 'Report';
    if (typeCol > 0 && !title) label = /activit/i.test(hint) || !hint ? 'Number of activities' : hint;

    // The "Value" layout repeats the number with its unit in the next column.
    const unitCell = c === valueCol ? body.map((r) => readCell(r[c + 1])).find(Boolean) : null;
    const found = unitCell?.unit || numeric[0].unit;
    const unit = own({ Meters: 'm', Watts: 'W' }, found) ?? found;

    // VO2 max and the like are about you, whichever sport's page they came from.
    const personal = groupOf(label) === 'Fitness';
    const adds = ADDS_UP.test(label) || typeCol > 0;
    const byDay = new Map();
    cells.forEach((cell, i) => {
      if (!cell || days[i] == null) return;
      const type = typeCol > 0 ? body[i][typeCol] : '';
      if (!isTraining(type) || /^(all|total)\b/i.test(type)) return;
      const key = `${days[i]}|${type}`;
      byDay.set(key, { day: days[i], type, values: [...(byDay.get(key)?.values ?? []), cell.value] });
    });
    // Several readings in a day are averaged, except weigh-ins: the newest is listed first and corrects the rest.
    const points = [...byDay.values()].map(({ day, type, values }) => ({ day, period, type, value: /weight|bmi/i.test(label) ? values[0] : mean(values) }))
      // A score or rate of zero means nothing was measured.
      .filter((p) => adds || p.value !== 0);
    if (/^total activity time$/i.test(label) && !unit) {
      for (const p of points) p.value /= 60;
      series.push({ label, unit: 'hours', points, sport: '', adds });
    } else if (points.length) series.push({ label, unit, points, sport: typeCol > 0 || personal ? '' : sport, adds });
  }
  return series.length ? { kind: 'series', series } : { kind: 'undated' };
}

function foldDates(rows) {
  const out = [['', ...rows[0].slice(1)]];
  let date = null;
  for (const r of rows.slice(1)) {
    if (r.filter(Boolean).length === 1 && /\d{4}/.test(r[0])) date = r[0];
    else if (date) out.push([date, ...r.slice(1)]);
  }
  return out;
}

function lifts(header, body, days, typeCol, hint) {
  const at = (re) => header.findIndex((h) => re.test(h));
  const reps = at(/^reps$/i);
  const rows = body.map((r, i) => ({ day: days[i], name: r[typeCol], reps: readCell(r[reps])?.value ?? 0 }))
    .filter((r) => r.day != null && r.name && r.reps > 0)
    .map((r) => ({ ...r, name: tidy(r.name) }));
  return { kind: 'lifts', lifts: { label: /muscle/i.test(hint) ? 'Muscles you trained most' : /exercise/i.test(hint) ? 'Exercises you did most' : 'Strength, by reps', rows } };
}
const tidy = (s) => { const t = s.replace(/_/g, ' ').trim(); return /[a-z]/.test(t) ? t : t.charAt(0) + t.slice(1).toLowerCase(); };

const covered = (points) => points.reduce((n, p) => n + p.period, 0);
const has = (map, p) => { for (let k = 0; k < p.period; k++) if (map.has(p.day + k)) return true; return false; };

/** Joins the pieces of one stat (say, eight 4-week files), keeping the finest detail for each day. */
export function mergeSeries(list) {
  const groups = new Map();
  for (const s of list) {
    const key = `${s.label}|${s.sport}`.toLowerCase();
    const same = groups.get(key) ?? [];
    // Two "Average Heart Rate" files can be for different sports without saying so.
    // If they disagree, they stay apart.
    const home = same.find((g) => !conflicts(g, s));
    if (home) {
      home.points.push(...s.points);
      home.unit ||= s.unit;
    } else same.push({ ...s, points: [...s.points] });
    groups.set(key, same);
  }
  const merged = [...groups.values()].flatMap((same) => same.map((s, i) => ({
    ...s, name: s.label, label: s.sport ? `${s.label}, ${s.sport.toLowerCase()}` : same.length > 1 ? `${s.label} (file ${i + 1})` : s.label, points: finest(s),
  }))).filter((s) => s.points.length);
  // A pace across walks, rides and runs means little once there is one per sport.
  return merged.filter((s) => s.sport || !/pace|speed/i.test(s.name) || !merged.some((o) => o.sport && o.name === s.name));
}

function conflicts(a, b) {
  const id = (p) => `${p.day}|${p.period}|${p.type ?? ''}`;
  const known = new Map(a.points.map((p) => [id(p), p.value]));
  const shared = b.points.filter((p) => known.has(id(p)));
  const off = shared.filter((p) => Math.abs(known.get(id(p)) - p.value) > Math.abs(p.value) * 0.02 + 0.5);
  return off.length > shared.length * 0.2;
}

/** Zeros before the first and after the last real value are weeks without the watch. */
function trim(list) {
  const real = list.map((p) => p.value !== 0);
  return list.slice(real.indexOf(true) < 0 ? list.length : real.indexOf(true), real.lastIndexOf(true) + 1);
}

function finest({ points, adds }) {
  const periods = [1, 7, 30].map((n) => {
    // Rows per activity type add up to the month, whichever files they came from.
    const rows = new Map(points.filter((p) => p.period === n).map((p) => [`${p.day}|${p.type ?? ''}`, p]));
    const days = new Map();
    for (const p of rows.values()) days.set(p.day, { day: p.day, period: n, value: (days.get(p.day)?.value ?? 0) + p.value });
    return trim([...days.values()].sort((a, b) => a.day - b.day));
  }).filter((l) => l.length);
  if (!periods.length) return [];
  if (adds) return periods.reduce((best, l) => (covered(l) > covered(best) * 1.1 ? l : best)).sort((a, b) => a.day - b.day);
  const kept = new Map();
  for (const level of periods) for (const p of level) if (!has(kept, p)) kept.set(p.day, p);
  return [...kept.values()].sort((a, b) => a.day - b.day);
}

/** Every chart for one year, including those that come from the nights and steps. */
export function trends(data, year) {
  const from = (list, label, unit, get, adds = false) => ({
    label, unit, adds, sport: '', points: list.filter((x) => get(x) != null).map((x) => ({ day: x.day, period: x.span ?? 1, value: get(x) })),
  });
  const own = [
    from(data.nights, 'Sleep score', '', (n) => n.score),
    from(data.nights, 'Time asleep', 'hours', (n) => n.hours),
    from(data.nights, 'Resting Heart Rate', 'bpm', (n) => n.restingHr),
    from(data.nights, 'HRV, 7-day average', 'ms', (n) => n.hrv),
    from(data.steps, 'Steps', '', (s) => s.steps, true),
  ].filter((s) => s.points.length);
  // The workout list already gives these, per sport and exactly.
  const repeated = data.workouts.length ? /^(number of activities|total distance|total activity time)$/i : /^$/;
  const order = GROUPS.map(([name]) => name);
  const charts = mergeSeries([...own, ...(data.series ?? [])].map((s) => ({ ...s, points: s.points.filter((p) => yearOf(p.day) === year) })).filter((s) => s.points.length))
    .filter((s) => !repeated.test(s.name));
  const groups = new Map();
  for (const s of charts) groups.set(groupOf(s.label), [...(groups.get(groupOf(s.label)) ?? []), s]);
  return [...groups].map(([name, list]) => ({ name, list }))
    .sort((a, b) => (order.indexOf(a.name) + 99) % 99 - (order.indexOf(b.name) + 99) % 99);
}

/** The most-repeated exercises or muscles in a year. */
export function topLifts(lists, year, limit = 8) {
  const byLabel = new Map();
  for (const { label, rows } of lists ?? []) {
    const days = byLabel.get(label) ?? new Map();
    for (const r of rows) if (yearOf(r.day) === year) days.set(`${r.day}|${r.name}`, r);
    byLabel.set(label, days);
  }
  return [...byLabel].map(([label, days]) => {
    const total = new Map();
    for (const r of days.values()) total.set(r.name, (total.get(r.name) ?? 0) + r.reps);
    return { label, top: [...total].map(([name, reps]) => ({ name, reps })).sort((a, b) => b.reps - a.reps).slice(0, limit) };
  // A single entry only repeats the gym total.
  }).filter((l) => l.top.length > 1);
}
