import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFiles } from '../site/src/load.js';
import { trends, topLifts, readCell, nameHint } from '../site/src/series.js';
import { yearsIn, summarize } from '../site/src/stats.js';
import { isoOf, toDay } from '../site/src/dates.js';
import { blob, makeZip } from './helpers.js';

const today = toDay(2026, 12, 27);
const load = (files) => loadFiles(Object.entries(files).map(([name, x]) => ({ name, blob: typeof x === 'string' ? blob(x) : x })), { today });
const charts = async (files) => {
  const data = await load(files);
  assert.deepEqual(data.problems, []);
  return Object.fromEntries(trends(data, 2026).flatMap((g) => g.list.map((s) => [s.label, { group: g.name, unit: s.unit, points: s.points.map((p) => [isoOf(p.day), +p.value.toFixed(3), p.period]) }])));
};

// One made-up file per layout Garmin Connect uses.
test('monthly rows with a title and a repeated value', async () => {
  const c = await charts({
    'a.csv': '\uFEFFAverage Heart Rate\n,Value,Heart Rate\n2026-06-01,140,140 bpm\n2026-07-01,142,142 bpm\n',
    'b.csv': '\uFEFFAverage Pace\n,Value,Pace\n2026-06-01,6.50,6:30 /km\n2026-07-01,6.25,6:15 /km\n',
    'c.csv': '\uFEFFAverage Vertical Ratio\n,Value,Average Vertical Ratio\n2026-06-01,8.123456,8.12%\n2026-07-01,--,--\n',
  });
  assert.deepEqual(c['Average Heart Rate'], { group: 'Training detail', unit: 'bpm', points: [['2026-06-01', 140, 30], ['2026-07-01', 142, 30]] });
  assert.deepEqual(c['Average Pace'].unit, 'min /km');
  assert.deepEqual(c['Average Vertical Ratio'].unit, '%');
});
test('rows per activity type are added up, without the motorbike', async () => {
  const c = await charts({ 'a.csv': 'Total Ascent\n,Activity Type,Value\nJun 2026,Running,"1,100 m"\nJun 2026,Cycling,200 m\nJun 2026,Motorcycling,900 m\nJul 2026,Running,50 m\n' });
  assert.deepEqual(c['Total Ascent'], { group: 'Every day', unit: 'm', points: [['2026-06-01', 1300, 30], ['2026-07-01', 50, 30]] });
});
test('VO2 max has more cells than headers', async () => {
  const c = await charts({ 'a.csv': '\uFEFFVO₂ Max,\n,VO₂ Max\nJun 2026,VO₂ Max,40.0\nJul 2026,VO₂ Max,41.0\n' });
  assert.deepEqual(c['VO₂ Max'], { group: 'Fitness', unit: '', points: [['2026-06-01', 40, 30], ['2026-07-01', 41, 30]] });
});
test('weekly, daily and odd layouts', async () => {
  const c = await charts({
    'stress.csv': ',Stress\n12/06/2026,30\n12/13/2026,28\n',
    'cal.csv': ',Active Calories,Resting Calories,Total\n12/06/2026,"1,400",11000,12400\n12/13/2026,900,11000,11900\n',
    'int.csv': 'Intensity Minutes\n,Actual,Value\n2026-11-29,0,150\n2026-12-06,30,150\n2026-12-13,45,150\n',
    'bb.csv': ',Daily High,Daily Low\n12/01/2026,90,12\n12/02/2026,95,5\n',
    'hrv.csv': 'Date,Overnight HRV,Baseline,7d Avg\nDec 26,60ms,55ms - 70ms,58ms\nDec 25,--,--,--\nDec 24,61ms,55ms - 70ms,58ms\n',
    'ftp.csv': 'Functional Threshold Power,Cycling Watts,Cross Country Skiing Watts\n12/06/2026,200 Watts,\n12/13/2026,205 Watts,\n',
    'ox.csv': 'Pulse Ox\n,SpO₂\n12/20/2026 11:00 PM - 12:00 AM,97%\n12/20/2026 10:00 PM - 11:00 PM,95%\n',
    'acc.csv': 'Acclimation\n,Elevation,SpO₂\n12/20/2026,"""100"" m",97%\n12/21/2026,"100" m,96%\n',
    'weight.csv': 'Time,Weight,Change,BMI,Body Fat\n"Jun 12, 2026"\n7:30 AM,70.0 kg,\'+0.5 kg,22.0,--\n8:30 AM,71.0 kg,1.0 kg,22.2,--\n"Jun 10, 2026"\n7:30 AM,69.5 kg,--,21.9,--\n',
  });
  assert.deepEqual(c.Stress.points, [['2026-12-06', 30, 7], ['2026-12-13', 28, 7]]);
  assert.deepEqual(c['Active Calories'].points[0], ['2026-12-06', 1400, 7]);
  assert.equal(c['Resting Calories'], undefined);
  assert.deepEqual(c['Intensity Minutes'].points, [['2026-12-06', 30, 7], ['2026-12-13', 45, 7]]);
  assert.deepEqual(c['Body Battery, daily low'].points, [['2026-12-01', 12, 1], ['2026-12-02', 5, 1]]);
  assert.equal(c['HRV, 7-day average'].points.length, 2);
  const hrv = c['HRV, overnight'];
  assert.deepEqual([hrv.unit, hrv.points], ['ms', [['2026-12-24', 61, 1], ['2026-12-26', 60, 1]]]);
  assert.deepEqual([c['Cycling threshold power (FTP)'].unit, c['Skiing threshold power (FTP)']], ['W', undefined]);
  assert.deepEqual(c['Pulse Ox'].points, [['2026-12-20', 97, 1], ['2026-12-21', 96, 1]]);
  assert.equal(c.Elevation, undefined);
  assert.deepEqual([c.Weight.unit, c.Weight.points], ['kg', [['2026-06-10', 69.5, 1], ['2026-06-12', 70, 1]]]);
});
test('the 1 year sleep report fills in where no single nights are known', async () => {
  const data = await load({
    'year.csv': '\uFEFFDate,Avg Score,Avg Quality,Avg Duration,Avg Sleep Need,Avg Bedtime,Avg Wake Time\nDec 6-12,73,Fair,7h 5min,8h 0min,11:30 PM,7:00 AM\nNov 29 - Dec 5,80,Good,7h 30min,8h 0min,11:30 PM,7:00 AM\n',
    'nights.csv': 'Sleep Score 4 Weeks,Score,Resting Heart Rate,HRV Status,Quality,Duration,Bedtime,Wake Time\n2026-12-08,50,46,54,Poor,6h 0min,11:40 PM,7:34 AM\n',
  });
  assert.deepEqual(data.problems, []);
  assert.equal(data.nights.length, 1);
  const score = trends(data, 2026).find((g) => g.name === 'Sleep').list.find((s) => s.label === 'Sleep score');
  assert.deepEqual(score.points.map((p) => [isoOf(p.day), p.value]), [['2026-11-29', 80], ['2026-12-08', 50]]);
});
test('pieces of one stat join, different sports with one name stay apart', async () => {
  const c = await charts({
    'Garmin Body Battery - May 17 - Jun 13.csv': ',Daily High,Daily Low\n06/12/2026,90,12\n06/13/2026,95,5\n',
    'Garmin Body Battery - Jun 14 - Jul 11.csv': ',Daily High,Daily Low\n06/14/2026,80,12\n06/15/2026,85,5\n',
    'Garmin 1 Year - Running - Max Heart Rate.csv': 'Max Heart Rate\n,Value,Heart Rate\n2026-06-01,180,180 bpm\n2026-07-01,182,182 bpm\n',
    'Garmin 1 Year - Cycling - Max Heart Rate.csv': 'Max Heart Rate\n,Value,Heart Rate\n2026-06-01,150,150 bpm\n2026-07-01,155,155 bpm\n',
  });
  assert.equal(c['Body Battery, daily high'].points.length, 4);
  assert.deepEqual(Object.keys(c).filter((k) => /Max/.test(k)), ['Max Heart Rate, running', 'Max Heart Rate, cycling']);
});
test('a report nobody has seen before still becomes a chart', async () => {
  const c = await charts({ 'Garmin 1 Year - Moon Readiness.csv': 'Date,Lunar Points\n2026-06-01,5\n2026-06-02,6\n' });
  assert.deepEqual(Object.keys(c), ['Lunar Points']);
});
test('strength reports become lists', async () => {
  const data = await load({ 'Garmin 1 Year - Exercises.csv': ',Activity Type,Reps,Volume\nJun 2026,Bench Press,100,5000\nJul 2026,Bench Press,"1,100",5000\nJul 2026,Squat,300,9000\n' });
  assert.deepEqual(topLifts(data.lifts, 2026), [{ label: 'Exercises you did most', top: [{ name: 'Bench Press', reps: 1200 }, { name: 'Squat', reps: 300 }] }]);
  assert.deepEqual(yearsIn(data), [2026]);
});
test('files without dates or data are listed, not treated as errors', async () => {
  const data = await load({
    'Progress Summary.csv': '"Total Distance","100.00 km"\n"Activities","84"\n"Activity Calories","10,000"\n',
    'Empty.csv': 'Sleep Score 4 Weeks,Score,Duration,Bedtime,Wake Time\n2026-05-01,--,--,--,--\n',
  });
  assert.deepEqual([data.problems.length, data.unused.map((u) => u.name)], [0, ['Progress Summary.csv', 'Empty.csv']]);
});
test('a ZIP of CSVs works, but CSVs inside the official export stay closed', async () => {
  const csv = ',Stress\n12/06/2026,30\n12/13/2026,28\n';
  assert.equal((await load({ 'mine.zip': makeZip({ 'a/Stress.csv': csv }) })).series.length, 1);
  assert.equal((await load({ 'e.zip': makeZip({ 'DI_CONNECT/x.json': '{}', 'IT_ORDERS/orders.csv': csv }) })).series.length, 0);
});
test('other reports alone still give the page its dates', async () => {
  const s = summarize(await load({ 's.csv': ',Stress\n12/06/2026,30\n12/13/2026,28\n' }), 2026);
  assert.deepEqual([isoOf(s.first), isoOf(s.last)], ['2026-12-06', '2026-12-19']);
});
test('cells and names', () => {
  assert.equal(readCell("'-10").value, -10);
  assert.equal(readCell('55ms - 70ms'), null);
  assert.equal(readCell('Fair'), null);
  assert.equal(nameHint('Garmin 1 Year - Health Stats - Sleep.csv'), 'Health Stats, Sleep');
  assert.equal(nameHint('Garmin Body Battery - May 17 - Jun 13.csv'), 'Body Battery');
});
test('monthly rows in month/day order are not days in January', async () => {
  const c = await charts({ 'a.csv': ',Hill Score\n01/01/2026,0\n02/01/2026,15\n03/01/2026,12\n04/01/2026,12\n' });
  assert.deepEqual(c['Hill Score'].points, [['2026-02-01', 15, 30], ['2026-03-01', 12, 30], ['2026-04-01', 12, 30]]);
});
test('files per sport and for all sports never count twice', async () => {
  const c = await charts({
    'Garmin 1 Year - All Activities - Total Activity Time.csv': 'Total Activity Time\n,Activity Type,Value\nJun 2026,Running,90\nJun 2026,Cycling,60\n',
    'Garmin 1 Year - Running - Total Activity Time.csv': 'Total Activity Time\n,Activity Type,Value\nJun 2026,Running,90\n',
    'Average Speed.csv': 'Average Speed\n,Value,Speed\n2026-06-01,20,20 kph\n2026-07-01,20,20 kph\n',
    'Garmin 1 Year - Cycling - Average Speed.csv': 'Average Speed\n,Value,Speed\n2026-06-01,25,25 kph\n',
  });
  assert.deepEqual(c['Total Activity Time'].points, [['2026-06-01', 2.5, 30]]);
  assert.deepEqual(c['Average Speed, cycling'].points, [['2026-06-01', 25, 30]]);
  assert.equal(c['Average Speed'], undefined);
});
test('unnamed files that disagree are kept apart', async () => {
  const f = (v) => `Average Heart Rate\n,Value,Heart Rate\n2026-06-01,${v},${v} bpm\n2026-07-01,${v},${v} bpm\n`;
  const c = await charts({ 'Average Heart Rate.csv': f(140), 'Average Heart Rate (1).csv': f(140), 'Average Heart Rate (2).csv': f(110) });
  assert.deepEqual(Object.keys(c), ['Average Heart Rate (file 1)', 'Average Heart Rate (file 2)']);
});
test('a year holding only zeros is not offered', async () => {
  const data = await load({ 'i.csv': 'Intensity Minutes\n,Actual,Value\n2025-12-29,0,150\n2026-01-05,40,150\n2026-01-12,40,150\n' });
  assert.deepEqual(yearsIn(data), [2026]);
});
