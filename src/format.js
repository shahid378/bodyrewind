import { isoOf } from './dates.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthName = (m) => MONTHS[m];

export const count = (n) => Math.round(n).toLocaleString('en-US');
export const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
export const date = (day) => { const iso = isoOf(day); return `${+iso.slice(8)} ${MONTHS[iso.slice(5, 7) - 1]}`; };
export const duration = (hours) => {
  const m = Math.round(hours * 60);
  return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
};
export const clock = (minutes, h24) => {
  const h = Math.floor(minutes / 60), mm = String(minutes % 60).padStart(2, '0');
  return h24 ? `${String(h).padStart(2, '0')}:${mm}` : `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
};
export const distance = (km, miles) => {
  const d = miles ? km / 1.609344 : km;
  return `${d < 100 ? +d.toFixed(1) : count(d)} ${miles ? 'mi' : 'km'}`;
};
export const bigCount = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million` : count(n));
