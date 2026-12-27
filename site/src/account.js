// Reads the JSON files in Garmin's full account export (the DI_CONNECT folder).
// Garmin does not document them. In activity summaries, durations are in milliseconds
// and distances in centimetres.

import { dayOf } from './dates.js';

const FAMILIES = [
  ['activities', /summarizedActivities[^/]*\.json$/i],
  ['sleep', /sleepData[^/]*\.json$/i],
  ['daily', /UDSFile[^/]*\.json$/i],
];

/** Which family a file in the export belongs to, or null for the many we never open. */
export const familyOf = (path) => FAMILIES.find(([, re]) => re.test(path))?.[0] ?? null;

const positive = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null);
// "2026-11-29T23:05:00.0" carries no zone but is in GMT.
const gmt = (v) => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v) return null;
  const ms = Date.parse(v.replace(' ', 'T').replace(/\.\d+$/, '').replace(/Z?$/, 'Z'));
  return Number.isNaN(ms) ? null : ms;
};
const minutesOf = (ms) => Math.floor(ms / 6e4) % 1440;

/** @param {{family: string, json: any}[]} files */
export function readAccount(files) {
  const rows = (family) => files.filter((f) => f.family === family)
    .flatMap((f) => (Array.isArray(f.json) ? f.json : [f.json])).filter((r) => r && typeof r === 'object');

  const workouts = [];
  for (const a of rows('activities').flatMap((r) => r.summarizedActivitiesExport ?? (r.activityId ? [r] : [])).filter(Boolean)) {
    const local = +a.startTimeLocal || +a.beginTimestamp || +a.startTimeGmt;
    // A triathlon is listed as a whole and again as its legs.
    if (!local || !positive(a.duration) || a.parentId) continue;
    const reps = positive(a.totalReps)
      ?? (Array.isArray(a.summarizedExerciseSets) ? a.summarizedExerciseSets : []).reduce((n, s) => n + (positive(s?.reps) ?? 0), 0);
    workouts.push({
      day: Math.floor(local / 864e5),
      start: minutesOf(local),
      type: String(a.activityType?.typeKey ?? a.activityType ?? 'other').toLowerCase(),
      hours: a.duration / 3.6e6,
      km: (positive(a.distance) ?? 0) / 1e5,
      reps,
    });
  }

  const stress = { label: 'Stress', unit: '', adds: false, sport: '', points: [] };
  const active = { label: 'Active Calories', unit: '', adds: true, sport: '', points: [] };
  const steps = [], offsets = new Map(), resting = new Map();
  for (const d of rows('daily')) {
    if (typeof d.calendarDate !== 'string') continue;
    const day = dayOf(d.calendarDate);
    const utc = gmt(d.wellnessStartTimeGmt), local = gmt(d.wellnessStartTimeLocal);
    if (utc != null && local != null) offsets.set(day, local - utc);
    if (positive(d.restingHeartRate)) resting.set(day, +d.restingHeartRate);
    const level = positive(d.allDayStress?.aggregatorList?.find((a) => a.type === 'TOTAL')?.averageStressLevel);
    if (level) stress.points.push({ day, period: 1, value: level });
    if (positive(d.activeKilocalories)) active.points.push({ day, period: 1, value: +d.activeKilocalories });
    if (positive(d.totalSteps)) steps.push({ day, steps: +d.totalSteps, span: 1 });
  }

  const nights = [];
  for (const s of rows('sleep')) {
    if (typeof s.calendarDate !== 'string') continue;
    const day = dayOf(s.calendarDate);
    const seconds = ['deepSleepSeconds', 'lightSleepSeconds', 'remSleepSeconds']
      .reduce((n, k) => n + (positive(s[k]) ?? 0), 0);
    const score = positive(s.sleepScores?.overallScore ?? s.sleepScores?.overall?.value);
    if (!seconds && score == null) continue;
    const from = gmt(s.sleepStartTimestampGMT), to = gmt(s.sleepEndTimestampGMT);
    // Times are in GMT; the daily file knows how far that was from the wearer's clock.
    const shift = offsets.get(day) ?? (to == null ? 0 : -new Date(to).getTimezoneOffset() * 6e4);
    nights.push({
      day,
      score,
      hours: seconds ? seconds / 3600 : null,
      bed: from == null ? null : minutesOf(from + shift),
      wake: to == null ? null : minutesOf(to + shift),
      restingHr: resting.get(day) ?? null,
    });
  }
  return { workouts, nights, steps, series: [stress, active].filter((s) => s.points.length) };
}
