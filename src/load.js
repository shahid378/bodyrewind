import { readZip } from './zip.js';
import { readReport } from './reports.js';
import { readAccount, familyOf } from './account.js';

/**
 * Turns whatever was dropped (ZIPs, CSVs, an unzipped folder) into one set of records.
 * @param {{name: string, blob: Blob}[]} files
 * @param {{today: number, miles?: boolean, onProgress?: (text: string) => void}} options
 */
export async function loadFiles(files, { today, miles = false, onProgress = () => {} }) {
  const data = { workouts: [], nights: [], steps: [], problems: [], csvActivities: false };
  const account = [], unused = [];

  const visit = async (name, text) => {
    const short = name.split('/').pop();
    const family = familyOf(name);
    if (family) {
      onProgress(`Reading ${{ activities: 'workouts', sleep: 'sleep', daily: 'steps' }[family]}`);
      try { account.push({ family, json: JSON.parse(await text()) }); }
      catch { data.problems.push(`${short} could not be read, so it was skipped.`); }
    } else if (/\.csv$/i.test(name)) {
      const report = readReport(await text(), { today, miles });
      if (report.kind === 'weekly-sleep') {
        data.problems.push(`${short} only has weekly averages. In the sleep report, choose 4 weeks and export again to get single nights.`);
      } else if (report.kind === 'unknown') {
        unused.push(short);
      } else {
        if (report.kind === 'activities') data.csvActivities = true;
        for (const k of ['workouts', 'nights', 'steps']) if (report[k]) data[k].push(...report[k]);
      }
    }
  };

  for (const { name, blob } of files) {
    if (/\.zip$/i.test(name)) {
      onProgress('Opening the ZIP');
      try {
        for (const e of await readZip(blob)) {
          if (familyOf(e.name) || /(^|\/)(Activities|Sleep|Steps)[^/]*\.csv$/i.test(e.name)) await visit(e.name, e.text);
        }
      } catch (err) { data.problems.push(`${name}: ${err.message}`); }
    } else await visit(name, () => blob.text());
  }

  if (unused.length) {
    const names = unused.slice(0, 3).join(', ') + (unused.length > 3 ? ` and ${unused.length - 3} more` : '');
    data.problems.push(`Not used: ${names}. This page reads the Activities, Sleep and Steps reports, exported in English.`);
  }

  const fromAccount = readAccount(account);
  for (const k of ['workouts', 'nights', 'steps']) data[k].push(...fromAccount[k]);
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
