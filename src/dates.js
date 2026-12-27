// Dates are handled as day numbers (days since 1970-01-01), never as Date objects
// in the viewer's time zone. A night belongs to the day you woke up, as in Garmin Connect.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export const toDay = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;
export const isoOf = (day) => new Date(day * 864e5).toISOString().slice(0, 10);
export const dayOf = (iso) => toDay(+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10));
export const yearOf = (day) => +isoOf(day).slice(0, 4);
export const monthOf = (day) => +isoOf(day).slice(5, 7) - 1;

const valid = (y, m, d) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const day = toDay(y, m, d);
  return isoOf(day).endsWith(`-${String(d).padStart(2, '0')}`) ? day : null;
};
const fullYear = (y) => (y < 100 ? 2000 + y : y);

/** "Dec 31", "31 Dec", "Dec 31, 2026" -> day. Without a year it takes the latest one not after `today`. */
function named(text, today) {
  const m = text.match(/^([a-z]{3})[a-z]*\.? (\d{1,2})(?:,? (\d{4}))?$/i);
  const n = !m && text.match(/^(\d{1,2}) ([a-z]{3})[a-z]*\.?(?:,? (\d{4}))?$/i);
  // "Jun 2026" is a month and "Nov 29 - Dec 5" a week. Both go by their first day.
  const whole = !m && !n && text.match(/^([a-z]{3})[a-z]*\.? (\d{4})$/i);
  if (whole) return valid(+whole[2], MONTHS.indexOf(whole[1].toLowerCase()) + 1, 1);
  const range = !m && !n && text.match(/^([a-z]{3,9}\.? \d{1,2}(?:, \d{4})?) ?[-–] ?(?:[a-z]{3,9}\.? )?\d{1,2}(, \d{4})?$/i);
  if (range) return named(/\d{4}/.test(range[1]) ? range[1] : range[1] + (range[2] ?? ''), today);
  if (!m && !n) return null;
  const month = MONTHS.indexOf((m ? m[1] : n[2]).toLowerCase()) + 1;
  const d = +(m ? m[2] : n[1]);
  const y = +(m ? m[3] : n[3]) || 0;
  if (!month) return null;
  if (y) return valid(y, month, d);
  const thisYear = yearOf(today);
  // Two days of slack for time zones. 29 February may need to look further back.
  for (let k = 0; k < 8; k++) {
    const day = valid(thisYear - k, month, d);
    if (day != null && day <= today + 2) return day;
  }
  return null;
}

/**
 * Reads a whole column of dates at once. Garmin writes dates in the account's own
 * format, so "03-04-26" alone is ambiguous. The column as a whole usually isn't:
 * only one order gives real dates that run closely together.
 * @returns {(number|null)[]} day numbers
 */
export function parseDateColumn(values, today) {
  const texts = values.map((v) => (v || '').trim().replace(/[ T]\d{1,2}:\d\d.*$/, ''));
  const parts = texts.map((t) => t.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/)?.slice(1).map(Number));
  const orders = [
    ([y, m, d]) => (y > 31 ? valid(y, m, d) : null),
    ([d, m, y]) => valid(fullYear(y), m, d),
    ([m, d, y]) => valid(fullYear(y), m, d),
    ([y, m, d]) => (y <= 31 ? valid(fullYear(y), m, d) : null),
  ];
  // With slashes and a full year, Garmin's reports put the month first. This matters for
  // monthly rows, where 01/01, 02/01, 03/01 would pass for three days in January.
  const slashes = texts.every((t, i) => !parts[i] || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t));
  const count = parts.filter(Boolean).length;
  let best = null;
  for (const order of orders) {
    if (!count) break;
    const days = parts.map((p) => (p ? order(p) : null));
    const found = days.filter((d) => d != null);
    if (found.length < count) continue;
    let spread = 0;
    for (let i = 1; i < found.length; i++) spread += Math.abs(found[i] - found[i - 1]);
    if (found.some((d) => d > today + 2)) spread += 1e6;
    if (slashes && order !== orders[2]) spread += 1e5;
    if (!best || spread < best.spread) best = { days, spread };
  }
  return texts.map((t, i) => best?.days[i] ?? named(t, today));
}
