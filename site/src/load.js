import { readZip, textUpTo } from './zip.js';
import { readReport } from './reports.js';
import { readAccount, familyOf } from './account.js';
import { toDay } from './dates.js';

// Far above anything Garmin writes. Past these, a file is damaged or hostile and could freeze the tab.
const MAX_CSV = 10e6, MAX_JSON = 100e6;
const FIRST_DAY = toDay(1990, 1, 1), LAST_DAY = toDay(2100, 1, 1);
const dated = (x) => Number.isInteger(x.day) && x.day >= FIRST_DAY && x.day < LAST_DAY;

/**
 * Turns whatever was dropped (ZIPs, CSVs, an unzipped folder) into one set of records.
 * @param {{name: string, blob: Blob}[]} files
 * @param {{today: number, miles?: boolean, onProgress?: (text: string) => void}} options
 */
export async function loadFiles(files, { today, miles = false, onProgress = () => {} }) {
  const data = { workouts: [], nights: [], steps: [], series: [], lifts: [], problems: [], used: [], unused: [], csvActivities: false };
  const account = [];

  const visit = async (name, text) => {
    const short = name.split('/').pop();
    const family = familyOf(name);
    if (family) {
      onProgress(`Reading ${{ activities: 'workouts', sleep: 'sleep', daily: 'steps' }[family]}`);
      try { account.push({ family, json: JSON.parse(await text(MAX_JSON)) }); data.used.push({ name: short, as: 'account export' }); }
      catch { data.problems.push(`${short} could not be read, so it was skipped.`); }
    } else if (/\.csv$/i.test(name)) {
      let report;
      try { report = readReport(await text(MAX_CSV), { today, miles, name }); }
      catch { data.problems.push(`${short} could not be read, so it was skipped.`); return; }
      if (report.kind === 'activities') data.csvActivities = true;
      for (const k of ['workouts', 'nights', 'steps', 'series']) if (report[k]) data[k] = data[k].concat(report[k]);
      if (report.lifts) data.lifts.push(report.lifts);
      const as = {
        activities: `${report.workouts?.length} workouts`, sleep: `${report.nights?.length} nights`, steps: 'Steps',
        series: report.series?.map((s) => s.label).join(', '), lifts: report.lifts?.label,
      }[report.kind];
      const empty = [report.workouts, report.nights, report.steps].some((l) => l && !l.length);
      if (!as) data.unused.push({ name: short, why: report.kind === 'target' ? 'a daily target, not something you did' : 'no dates with numbers in it' });
      else if (empty) data.unused.push({ name: short, why: 'nothing recorded in that period' });
      else data.used.push({ name: short, as });
    } else data.unused.push({ name: short, why: 'not a CSV or Garmin export file' });
  };

  for (const { name, blob } of files) {
    if (/\.zip$/i.test(name)) {
      onProgress('Opening the ZIP');
      try {
        const entries = await readZip(blob);
        // Garmin's export also holds account and order files. Those stay closed.
        const official = entries.some((e) => /(^|\/)DI_CONNECT\//.test(e.name));
        for (const e of entries) {
          if (familyOf(e.name) || (!official && /\.csv$/i.test(e.name) && !/__MACOSX/.test(e.name))) await visit(e.name, e.text);
        }
      } catch (err) { data.problems.push(`${name}: ${err.message}`); }
    } else await visit(name, (limit) => textUpTo(blob.stream(), limit, name));
  }

  // File by file would lose the time zones, which the daily files hold for the sleep files.
  try {
    const fromAccount = readAccount(account);
    for (const k of ['workouts', 'nights', 'steps', 'series']) data[k] = data[k].concat(fromAccount[k]);
  } catch { data.problems.push('The account export has an unexpected layout, so it was skipped.'); }

  for (const k of ['workouts', 'nights', 'steps']) data[k] = data[k].filter(dated);
  data.series = data.series.map((s) => ({ ...s, points: s.points.filter(dated) })).filter((s) => s.points.length);
  data.lifts = data.lifts.map((l) => ({ ...l, rows: l.rows.filter(dated) }));
  return { ...data, ...dedupe(data) };
}

/** Reports overlap each other and the full export, so the same day can arrive twice. */
export function dedupe({ workouts, nights, steps }) {
  const seen = new Map();
  for (const w of workouts) seen.set(`${w.day}|${w.start}|${Math.round(w.hours * 60)}`, w);

  const filled = (n) => Object.values(n).filter((v) => v != null).length;
  const byNight = new Map();
  for (const n of nights) {
    const old = byNight.get(n.day);
    if (!old || filled(n) > filled(old)) byNight.set(n.day, n);
  }

  const daily = new Map();
  for (const s of steps) if (s.span === 1) daily.set(s.day, s);
  const weekly = new Map();
  for (const s of steps) {
    // A weekly total only counts if no single day inside it is known.
    if (s.span === 7 && ![0, 1, 2, 3, 4, 5, 6].some((k) => daily.has(s.day + k))) weekly.set(s.day, s);
  }
  const sort = (m) => [...m.values()].sort((a, b) => a.day - b.day);
  return { workouts: sort(seen), nights: sort(byNight), steps: [...sort(daily), ...sort(weekly)] };
}
