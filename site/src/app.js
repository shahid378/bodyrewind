import { loadFiles } from './load.js';
import { demoData } from './demo.js';
import { summarize, yearsIn, isGood } from './stats.js';
import { layout, draw } from './nights.js';
import { drawCard, headline } from './card.js';
import { toDay } from './dates.js';
import { trends, topLifts } from './series.js';
import { trendCard } from './trend-card.js';
import { countOnce } from './counter.js';
import * as f from './format.js';

const $ = (id) => document.getElementById(id);
// The address on the share image is wherever this copy of the site is hosted.
const SITE = /^(localhost|127\.|.*claude)/.test(location.host) ? 'BodyRewind for Garmin' : `${location.host}${location.pathname.replace(/\/(index\.html)?$/, '')}`;
const h24 = !new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;

const now = new Date();
const today = toDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
let data = demoData(), files = null, year = 2026, summary = null, active = null, loading = 0;

const miles = () => $('miles').checked;
const el = (tag, text, props) => Object.assign(document.createElement(tag), text == null ? {} : { textContent: text }, props);

function render() {
  summary = summarize(data, year);
  const { sleep, workouts } = summary;

  if (files) {
    $('title').textContent = `${headline(summary).join(' ')}`;
    $('lede').textContent = `Your ${year}, from ${f.date(summary.first)} to ${f.date(summary.last)}. Nothing left this tab.`;
    $('picture-title').textContent = sleep.list.length || workouts.list.length ? 'Every night, every workout' : `No single nights or workouts in ${year}`;
  }
  $('good-label').textContent = sleep.count && sleep.byHours === sleep.count ? 'Good night (7 h or more)' : 'Good night (score 80 or more)';

  const years = yearsIn(data);
  $('year-field').hidden = years.length < 2;
  $('year').replaceChildren(...years.map((y) => new Option(y, y, false, y === year)));

  renderSports(workouts);
  renderRecords(summary);
  renderEffect(sleep.effect);
  renderTrends();
  // The year picker lives above the picture, so only the picture itself goes.
  const nothing = !sleep.list.length && !workouts.list.length;
  for (const id of ['chart-part', 'legend', 'months-part']) $(id).hidden = nothing;
  $('months').replaceChildren(...summary.months.map((m, i) => {
    const row = el('tr'), nights = el('td'), wrap = el('div'), bar = el('i');
    bar.style.width = m.nights ? `${(m.good / 31) * 62}%` : '0';
    wrap.append(bar, m.nights ? `${m.good} of ${m.nights}` : 'No data');
    nights.append(wrap);
    row.append(el('td', f.monthName(i)), nights, el('td', m.workouts), el('td', m.hours.toFixed(1)));
    return row;
  }));
  drawChart();
  renderCard();
}

function renderSports({ sports }) {
  $('sports-part').hidden = !sports.length;
  $('sports').replaceChildren(...sports.map((s) => {
    const box = el('div', null, { className: 'sport' }), line = el('p'), bar = el('i');
    const extra = [f.plural(s.count, 'time'), s.km >= 1 && f.distance(s.km, miles()), s.reps && `${f.count(s.reps)} reps`];
    line.append(el('b', `${s.name}, ${s.hours < 10 ? +s.hours.toFixed(1) : f.count(s.hours)} h`), el('span', extra.filter(Boolean).join(', ')));
    bar.style.width = `${(s.hours / sports[0].hours) * 100}%`;
    box.append(line, bar);
    return box;
  }));
}

function renderRecords({ sleep, workouts, steps, restingHr }) {
  const time = (m) => f.clock(m, h24);
  const night = (n) => (n.bed == null || n.wake == null ? f.date(n.day) : `${f.date(n.day)}, ${time(n.bed)} to ${time(n.wake)}`);
  const run = (s) => `from ${f.date(s.from)}`;
  const rows = [
    sleep.hours && ['Average sleep', f.duration(sleep.hours), sleep.bedtime != null && `${time(sleep.bedtime)} to ${time(sleep.wake)}`],
    sleep.best && ['Best night', `Score ${sleep.best.score}`, night(sleep.best)],
    sleep.worst && ['Worst night', `Score ${sleep.worst.score}`, night(sleep.worst)],
    sleep.goodStreak.days > 1 && ['Longest run of good nights', `${sleep.goodStreak.days} nights`, run(sleep.goodStreak)],
    sleep.roughStreak.days > 1 && ['Longest run of rough nights', `${sleep.roughStreak.days} nights`, run(sleep.roughStreak)],
    workouts.streak.days > 1 && ['Longest training streak', `${workouts.streak.days} days`, run(workouts.streak)],
    workouts.longest && ['Longest workout', f.duration(workouts.longest.hours), f.date(workouts.longest.day)],
    steps.total && ['Steps', f.count(steps.total), steps.best && `most in a day: ${f.count(steps.best.steps)}, ${f.date(steps.best.day)}`],
    restingHr && ['Lowest resting heart rate', `${restingHr.restingHr} bpm`, f.date(restingHr.day)],
  ];
  $('records').replaceChildren(...rows.filter(Boolean).map(([label, value, note]) => {
    const row = el('div'), dd = el('dd', value);
    if (note) dd.append(el('small', note));
    row.append(el('dt', label), dd);
    return row;
  }));
}

function renderEffect(e) {
  $('effect-part').hidden = !e;
  if (!e) return;
  const gap = Math.round(e.after) - Math.round(e.rest);
  const title = gap === 0 ? 'Training days made no difference to your sleep score'
    : `You slept ${gap > 0 ? 'better' : 'worse'} after training, by ${f.plural(Math.abs(gap), 'point')}`;
  $('effect').replaceChildren(
    el('h2', title),
    el('p', `Your average sleep score was ${Math.round(e.after)} on the ${e.afterNights} nights after a workout and ${Math.round(e.rest)} on the ${e.restNights} nights after a rest day. That is a pattern, not proof of a cause.`),
  );
}

function renderTrends() {
  const groups = trends(data, year), lists = topLifts(data.lifts, year);
  const all = groups.flatMap((g) => g.list.flatMap((s) => s.points));
  $('trends-part').hidden = !all.length && !lists.length;
  const from = Math.min(...all.map((p) => p.day)), to = Math.max(...all.map((p) => p.day + p.period - 1));
  $('trends').replaceChildren(...groups.map(({ name, list }) => {
    const box = el('details', null, { open: name !== 'Training detail' }), grid = el('div', null, { className: 'cards' });
    grid.append(...list.map((s) => trendCard(s, from, to)));
    box.append(el('summary', `${name} (${list.length})`), grid);
    return box;
  }), ...lists.map(({ label, top }) => {
    const box = el('details', null, { open: true });
    box.append(el('summary', label), ...top.map((x) => {
      const row = el('div', null, { className: 'sport' }), line = el('p'), bar = el('i');
      line.append(el('b', x.name), el('span', `${f.count(x.reps)} reps`));
      bar.style.width = `${(x.reps / top[0].reps) * 100}%`;
      row.append(line, bar);
      return row;
    }));
    return box;
  }));
}

/** A small number says nobody uses this, so it stays hidden until it means something. */
function showCount(totals) {
  if (!totals || totals.recaps < 25) return;
  $('used-by').textContent = `${f.count(totals.recaps)} Garmin years drawn here so far.`;
  $('used-by').hidden = false;
}

function renderFiles({ used = [], unused = [] }) {
  const box = $('files-read');
  box.hidden = !used.length && !unused.length;
  box.querySelector('summary').textContent = `Used ${used.length} of ${f.plural(used.length + unused.length, 'file')}`;
  box.querySelector('ul').replaceChildren(
    ...unused.map((u) => el('li', `Not used: ${u.name} (${u.why})`)),
    ...used.map((u) => el('li', `${u.name}: ${u.as}`)),
  );
}

function drawChart() {
  const canvas = $('chart');
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!w) return;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const g = layout(summary, { x: 0, y: 0, w, h }, { small: 13 });
  draw(ctx, g, { h24, active });
  canvas.ariaLabel = `${summary.sleep.good} good nights, ${summary.sleep.rough} rough nights and ${summary.workouts.count} workouts in ${year}. Use the arrow keys to read single days.`;
  return g;
}

function showDay(day) {
  active = day;
  const g = drawChart(), tip = $('tip');
  tip.hidden = day == null;
  if (day == null) return;
  const night = summary.sleep.list.find((n) => n.day === day);
  const lines = [f.date(day)];
  if (night) {
    lines.push([isGood(night) ? 'Good night' : 'Rough night', night.score != null && `score ${night.score}`].filter(Boolean).join(', '));
    if (night.bed != null && night.wake != null) lines.push(`${f.clock(night.bed, h24)} to ${f.clock(night.wake, h24)}`);
    if (night.hours) lines.push(`${f.duration(night.hours)} asleep`);
  } else lines.push('No sleep recorded');
  for (const w of summary.workouts.list.filter((x) => x.day === day)) lines.push(`${w.type.replace(/_/g, ' ')}, ${f.duration(w.hours)}`);
  tip.textContent = lines.join('\n');
  const canvas = $('chart'), x = canvas.offsetLeft + g.xOf(day);
  tip.style.left = `${Math.max(8, Math.min(x + 14, canvas.offsetLeft + canvas.clientWidth - tip.offsetWidth))}px`;
  if (x + 14 + tip.offsetWidth > canvas.offsetLeft + canvas.clientWidth) tip.style.left = `${Math.max(8, x - tip.offsetWidth - 14)}px`;
}

let cardUrl = null;
async function renderCard() {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  drawCard(canvas, summary, {
    size: $('size-story').checked ? 'story' : 'post', miles: miles(), h24, credit: $('credit').checked ? SITE : '',
  });
  canvas.toBlob((blob) => {
    if (cardUrl) URL.revokeObjectURL(cardUrl);
    cardUrl = URL.createObjectURL(blob);
    $('card').src = $('save').href = cardUrl;
    $('save').download = `bodyrewind-${year}.png`;
  });
}

async function open(list) {
  if (!list.length) return;
  const turn = ++loading;
  $('problems').hidden = true;
  $('status').textContent = 'Reading your files';
  let next;
  try {
    next = await loadFiles(list, { today, miles: miles(), onProgress: (t) => { if (turn === loading) $('status').textContent = t; } });
  } catch (err) { next = { workouts: [], nights: [], steps: [], series: [], lifts: [], problems: [`Something went wrong while reading: ${err.message}`] }; }
  if (turn !== loading) return;

  const years = yearsIn(next);
  $('status').textContent = '';
  if (!years.length && !next.problems.length) next.problems.push('No dated Garmin data was found in there. Drop the Garmin export ZIP or CSV reports, exported in English.');
  $('problems').replaceChildren(...next.problems.map((p) => el('li', p)));
  $('problems').hidden = !next.problems.length;
  renderFiles(next);
  if (!years.length) return;
  data = next; files = list; active = null; $('tip').hidden = true;
  if (!years.includes(year)) year = years[0];
  render();
  countOnce('recaps').then(showCount);
}

/** Walks dropped folders too: Safari unzips downloads, so many people have a folder. */
async function dropped(transfer) {
  const roots = [...transfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!roots.length) return [...transfer.files].map((x) => ({ name: x.name, blob: x }));
  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) {
      const file = await new Promise((ok, no) => entry.file(ok, no));
      out.push({ name: entry.fullPath, blob: file });
      return;
    }
    const reader = entry.createReader();
    for (;;) {
      const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (!batch.length) return;
      for (const e of batch) await walk(e);
    }
  };
  for (const r of roots) await walk(r);
  return out;
}

$('file').addEventListener('change', (e) => {
  open([...e.target.files].map((x) => ({ name: x.name, blob: x })));
  e.target.value = '';
});
$('miles').addEventListener('change', () => (files && data.csvActivities ? open(files) : render()));
$('year').addEventListener('change', (e) => { year = +e.target.value; showDay(null); render(); });
for (const id of ['size-post', 'size-story', 'credit']) $(id).addEventListener('change', renderCard);
$('copy').addEventListener('click', async () => {
  const text = `My ${year}: ${headline(summary).join(' ').toLowerCase()}${$('credit').checked ? ` Yours: ${SITE.includes('.') ? 'https://' : ''}${SITE}` : ''}`;
  try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; }
  catch { $('copy').textContent = 'Copying was blocked'; }
  setTimeout(() => { $('copy').textContent = 'Copy caption'; }, 1800);
});

let depth = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); depth++; document.body.classList.add('over'); });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('over'); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => {
  e.preventDefault(); depth = 0; document.body.classList.remove('over');
  open(await dropped(e.dataTransfer));
});

const chart = $('chart');
const geometry = () => layout(summary, { x: 0, y: 0, w: chart.clientWidth, h: chart.clientHeight }, { small: 13 });
const clampDay = (d, g) => Math.max(g.start, Math.min(g.start + g.days - 1, d));
chart.addEventListener('pointermove', (e) => {
  const g = geometry();
  const day = clampDay(Math.floor((e.offsetX - g.gutter) / g.step) + g.start, g);
  if (day !== active) showDay(day);
});
chart.addEventListener('pointerleave', () => showDay(null));
chart.addEventListener('blur', () => showDay(null));
chart.addEventListener('keydown', (e) => {
  const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (e.key === 'Escape') showDay(null);
  if (!move) return;
  e.preventDefault();
  showDay(clampDay(active == null ? (summary.first ?? toDay(year, 1, 1)) : active + move, geometry()));
});

new ResizeObserver(() => drawChart()).observe(chart);
render();
countOnce('visits').then(showCount);
document.fonts.ready.then(drawChart);
