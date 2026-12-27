import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFiles } from '../site/src/load.js';
import { summarize, yearsIn } from '../site/src/stats.js';
import { trends } from '../site/src/series.js';
import { textUpTo } from '../site/src/zip.js';
import { toDay } from '../site/src/dates.js';

const today = toDay(2026, 12, 27);
/** Loads files the way the page does, then works out every number. */
const load = async (files) => {
  const data = await loadFiles(Object.entries(files).map(([name, body]) => ({ name, blob: new Blob([body]) })), { today });
  const years = yearsIn(data);
  for (const y of years) { summarize(data, y); trends(data, y); }
  return { data, years };
};
const GOOD = 'Date,Stress\n2026-01-01,30\n2026-01-02,31\n2026-01-03,32\n';

test('broken account files are skipped and the rest still loads', async () => {
  for (const [name, rows] of [
    ['UDSFile_a.json', [{ calendarDate: 'nonsense', totalSteps: 5, activeKilocalories: 9 }]],
    ['a_sleepData.json', [{ calendarDate: 'nonsense', deepSleepSeconds: 5 }]],
    ['summarizedActivities.json', [{ activityId: 1, startTimeLocal: 1e300, duration: 5 }]],
    ['summarizedActivities.json', [null, 1, { summarizedActivitiesExport: [null, { duration: {} }] }]],
    ['summarizedActivities.json', [{ activityId: 1, startTimeLocal: 1.79e12, duration: 5, summarizedExerciseSets: 5 }]],
    ['UDSFile_a.json', [{ calendarDate: '2026-01-01', allDayStress: { aggregatorList: [null] } }]],
  ]) assert.ok((await load({ [name]: JSON.stringify(rows), 'stress.csv': GOOD })).years.includes(2026), name);
});
test('column names and units are only ever text', async () => {
  for (const word of ['constructor', '__proto__', 'toString']) {
    const { data } = await load({ 'a.csv': `Date,${word}\n2026-01-01,5 ${word}\n2026-01-02,6 ${word}\n` });
    for (const s of data.series) { assert.equal(typeof s.label, 'string'); assert.equal(typeof s.unit, 'string'); }
  }
});
test('text past the limit is refused, not read to the end', async () => {
  let sent = 0;
  const endless = new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(1000)); } });
  await assert.rejects(textUpTo(endless, 5000, 'x.csv'), /too large/);
  assert.ok(sent < 20);
  assert.equal(await textUpTo(new Blob(['añb']).stream(), 5000, 'x.csv'), 'añb');
});
test('an oversized CSV does not stop the others', async () => {
  const { data, years } = await load({ 'big.csv': 'x'.repeat(10e6 + 1), 'stress.csv': GOOD });
  assert.equal(data.problems.length, 1);
  assert.deepEqual(years, [2026]);
});
