import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFiles } from '../src/load.js';
import { familyOf } from '../src/account.js';
import { readZip } from '../src/zip.js';
import { isoOf, toDay } from '../src/dates.js';
import { makeZip, blob } from './helpers.js';

const today = toDay(2026, 12, 27);
const load = (files, more) => loadFiles(Object.entries(files).map(([name, x]) => ({ name, blob: typeof x === 'string' ? blob(x) : x })), { today, ...more });

const ACTIVITIES = '\uFEFFActivity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Total Reps\r\n'
  + 'Running,2026-07-12 09:12:08,false,"Lunch, then run","10.50","1,150","01:02:30","150","--"\r\n'
  + 'Strength Training,2026-07-11 18:00:00,false,"Strength","0.00","300","00:45:00.5","110","1,210"\r\n'
  + 'Pool Swimming,2026-07-10 07:00:00,false,"Swim","1,500","300","00:40:00","--","--"\r\n'
  + 'Cycling,2026-07-09 07:00:00,false,"No time","20","300","--","--","--"\r\n';
const SLEEP = '\uFEFFSleep Score 4 Weeks,Score,Resting Heart Rate,Body Battery,Pulse Ox,Respiration,HRV Status,Quality,Duration,Sleep Need,Bedtime,Wake Time\n'
  + '2026-07-12,84,46,63,--,15.44,54,Good,7h 33min,8h 0min,11:40 PM,7:34 AM\n'
  + '2026-07-11,24,50,61,--,14.97,53,Poor,50min,8h 0min,9:14,10:04\n'
  + '2026-07-10,--,--,--,--,--,--,--,--,--,--,--\n';

test('reads the activities report', async () => {
  const { workouts, problems } = await load({ 'Activities.csv': ACTIVITIES });
  assert.deepEqual(problems, []);
  assert.equal(workouts.length, 3);
  const [swim, gym, run] = workouts;
  assert.equal(isoOf(run.day), '2026-07-12');
  assert.equal(run.start, 552);
  assert.equal(run.km, 10.5);
  assert.ok(Math.abs(run.hours - 1.0417) < 0.001);
  assert.equal(gym.reps, 1210);
  assert.equal(swim.km, 1.5);
});
test('converts miles and yards', async () => {
  const { workouts } = await load({ 'Activities.csv': ACTIVITIES }, { miles: true });
  assert.ok(Math.abs(workouts[2].km - 16.898) < 0.001);
  assert.ok(Math.abs(workouts[0].km - 1.3716) < 0.001);
});
test('reads the 4 week sleep report and skips nights without the watch', async () => {
  const { nights } = await load({ 'Sleep.csv': SLEEP });
  assert.equal(nights.length, 2);
  assert.deepEqual({ ...nights[1], day: isoOf(nights[1].day) }, { day: '2026-07-12', score: 84, hours: 7.55, bed: 1420, wake: 454, restingHr: 46 });
  assert.equal(nights[0].bed, 554);
});
test('explains weekly sleep and lists reports it does not use once', async () => {
  const { nights, problems } = await load({
    'Year.csv': 'Date,Avg Score,Avg Quality,Avg Duration,Avg Bedtime,Avg Wake Time\nJul 6-12,73,Fair,6h 29min,1:15 AM,8:01 AM\n',
    'Stress.csv': ',Stress\n07/06/2026,30\n',
    'Minutes.csv': 'Intensity Minutes\n,Actual,Value\n2026-07-06,30,30 min\n',
    'Hr.csv': 'Max Heart Rate\n,Value,Heart Rate\n2026-06-01,140,140 bpm\n',
    'Hill.csv': ',Hill Score\n07/06/2026,30\n',
  });
  assert.equal(nights.length, 0);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /choose 4 weeks/);
  assert.match(problems[1], /and 1 more/);
});
test('steps: tells weekly totals from days, and never counts a day twice', async () => {
  const weekly = '\uFEFF,Actual\n06/22/2026,40137\n06/29/2026,44749\n07/06/2026,51612\n';
  const daily = '\uFEFF,Actual,Goal\n07/06/2026,6178,8000\n07/07/2026,"2,751",8000\n';
  const { steps } = await load({ 'a.csv': weekly, 'b.csv': daily });
  assert.deepEqual(steps.map((s) => [isoOf(s.day), s.steps, s.span]), [
    ['2026-07-06', 6178, 1], ['2026-07-07', 2751, 1], ['2026-06-22', 40137, 7], ['2026-06-29', 44749, 7],
  ]);
});

const local = (h) => Date.UTC(2026, 6, 12, h);
const EXPORT = {
  'DI_CONNECT/DI-Connect-Fitness/someone_0_summarizedActivities.json': JSON.stringify([{ summarizedActivitiesExport: [
    { activityId: 1, activityType: 'running', startTimeLocal: local(9) + 12 * 6e4, startTimeGmt: local(4), duration: 3750000, distance: 1050000 },
    { activityId: 2, activityType: 'strength_training', startTimeLocal: local(18), duration: 3600000, summarizedExerciseSets: [{ reps: 40 }, { reps: 60 }, {}] },
    { activityId: 3, activityType: 'cycling', startTimeLocal: local(19), duration: 3600000, parentId: 9 },
  ] }]),
  'DI_CONNECT/DI-Connect-Aggregator/UDSFile_2026-07-01_2026-10-01.json': JSON.stringify([
    { calendarDate: '2026-07-12', totalSteps: 12034, restingHeartRate: 44, wellnessStartTimeGmt: '2026-07-11T18:30:00.0', wellnessStartTimeLocal: '2026-07-12T00:00:00.0' },
    { calendarDate: '2026-07-13', totalSteps: 0 },
  ]),
  'DI_CONNECT/DI-Connect-Wellness/2026-07-01_2026-10-01_1_sleepData.json': JSON.stringify([
    { calendarDate: '2026-07-12', sleepStartTimestampGMT: '2026-07-11T18:10:00.0', sleepEndTimestampGMT: '2026-07-12T02:04:00.0', deepSleepSeconds: 5400, lightSleepSeconds: 14400, remSleepSeconds: 7200, awakeSleepSeconds: 900, sleepScores: { overallScore: 84 } },
    { calendarDate: '2026-07-13', deepSleepSeconds: null },
  ]),
  'customer_data/customer.json': '{"email":"nobody@example.com"}',
};

for (const [label, options] of [['deflated', {}], ['stored', { store: true }], ['ZIP64', { zip64: true }]]) {
  test(`reads the full account export (${label})`, async () => {
    const { workouts, nights, steps, problems } = await load({ 'export.zip': makeZip(EXPORT, options) });
    assert.deepEqual(problems, []);
    assert.equal(workouts.length, 2);
    assert.deepEqual([workouts[0].km, workouts[0].start, workouts[1].reps], [10.5, 552, 100]);
    // 18:10 GMT is 23:40 for someone five and a half hours ahead.
    assert.deepEqual([nights.length, nights[0].bed, nights[0].wake, nights[0].hours, nights[0].restingHr], [1, 1420, 454, 7.5, 44]);
    assert.deepEqual(steps.map((s) => s.steps), [12034]);
  });
}
test('the same run in the export and the report counts once', async () => {
  const { workouts, nights } = await load({ 'export.zip': makeZip(EXPORT), 'Activities.csv': ACTIVITIES, 'Sleep.csv': SLEEP });
  assert.equal(workouts.filter((w) => w.type === 'running').length, 1);
  assert.equal(nights.length, 2);
});
test('a broken ZIP and broken JSON are reported, not fatal', async () => {
  const { problems, workouts } = await load({
    'half.zip': blob('PK not really'), 'x_summarizedActivities.json': '{oops', 'Activities.csv': ACTIVITIES,
  });
  assert.equal(problems.length, 2);
  assert.equal(workouts.length, 3);
});
test('only workout, sleep and daily files are ever opened', async () => {
  const names = (await readZip(makeZip(EXPORT))).map((e) => e.name);
  assert.deepEqual(names.map(familyOf), ['activities', 'daily', 'sleep', null]);
});
