import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDateColumn, isoOf, toDay } from '../site/src/dates.js';

const today = toDay(2026, 12, 27);
const read = (values, t = today) => parseDateColumn(values, t).map((d) => (d == null ? null : isoOf(d)));

test('reads ISO dates and drops the time', () => {
  assert.deepEqual(read(['2026-07-12 09:12:08', '2026-07-11 23:59:00']), ['2026-07-12', '2026-07-11']);
});
test('works out day and month order from the whole column', () => {
  assert.deepEqual(read(['03-04-26', '02-04-26', '01-04-26', '31-03-26']), ['2026-04-03', '2026-04-02', '2026-04-01', '2026-03-31']);
  assert.deepEqual(read(['04/03/2026', '04/02/2026', '04/01/2026', '03/31/2026']), ['2026-04-03', '2026-04-02', '2026-04-01', '2026-03-31']);
  assert.deepEqual(read(['03-04-26', '02-04-26', '01-04-26']), ['2026-04-03', '2026-04-02', '2026-04-01']);
});
test('dates without a year are the latest ones already past', () => {
  assert.deepEqual(read(['Jan 2', 'Jan 1', 'Dec 31'], toDay(2027, 1, 2)), ['2027-01-02', '2027-01-01', '2026-12-31']);
  assert.deepEqual(read(['11 Sep', '10 Sep']), ['2026-09-11', '2026-09-10']);
  assert.deepEqual(read(['Feb 29']), ['2024-02-29']);
});
test('rejects what is not a date', () => {
  assert.deepEqual(read(['--', '', '31/02/2026', 'Running']), [null, null, null, null]);
});
test('months and week ranges go by their first day', () => {
  assert.deepEqual(read(['Jun 2026', 'Dec 6-12', 'Nov 29 - Dec 5', 'Dec 28, 2025 - Jan 3, 2026']), ['2026-06-01', '2026-12-06', '2026-11-29', '2025-12-28']);
});
