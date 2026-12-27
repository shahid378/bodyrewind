/** Parses CSV text into rows of strings. Handles quotes, commas in numbers and a BOM. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}

/** "2,248" -> 2248. Garmin writes "--" when it has no value. */
export function number(value) {
  if (value == null || !/\d/.test(value)) return null;
  const n = parseFloat(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** "01:02:17" or "0:23:54.5" -> seconds */
export function clockSeconds(value) {
  if (!value || !/^\d+(:\d+){1,2}(\.\d+)?$/.test(value)) return null;
  return value.split(':').reduce((sum, part) => sum * 60 + parseFloat(part), 0);
}

/** "7h 40min" or "7:40" -> hours */
export function sleepHours(value) {
  if (!value) return null;
  const words = value.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/i);
  if (words && (words[1] || words[2])) return (+words[1] || 0) + (+words[2] || 0) / 60;
  const clock = value.match(/^(\d+):(\d\d)$/);
  return clock ? +clock[1] + clock[2] / 60 : null;
}

/** "11:40 PM" or "23:40" -> minutes after midnight */
export function clockMinutes(value) {
  const m = value?.match(/^(\d{1,2}):(\d\d)\s*([ap])?\.?m?\.?$/i);
  if (!m) return null;
  let h = +m[1];
  if (m[3]) h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return h < 24 ? h * 60 + +m[2] : null;
}
