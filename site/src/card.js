import { draw, layout, COLORS, FONT } from './nights.js';
import { date, clock, count, bigCount, distance, plural } from './format.js';

export const SIZES = { post: [1080, 1350], story: [1080, 1920] };

/** The six numbers under the picture, best ones first, skipping what the files didn't have. */
export function cardFigures(s, { miles, h24 }) {
  const run = s.workouts.sports.find((x) => x.name === 'Running');
  const ride = s.workouts.sports.find((x) => x.name === 'Cycling');
  const gym = s.workouts.sports.find((x) => x.name === 'Gym');
  return [
    s.workouts.count && [plural(s.workouts.count, 'workout'), plural(Math.round(s.workouts.hours), 'hour')],
    run?.km >= 1 && [distance(run.km, miles), 'run'],
    ride?.km >= 1 && [distance(ride.km, miles), 'cycled'],
    gym && [`${count(gym.hours)} h`, gym.reps ? `in the gym, ${count(gym.reps)} reps` : 'in the gym'],
    s.sleep.goodStreak.days > 1 && [`${s.sleep.goodStreak.days} in a row`, 'best run of good nights'],
    s.sleep.bedtime != null && [clock(s.sleep.bedtime, h24), 'average bedtime'],
    s.steps.total && [bigCount(s.steps.total), 'steps'],
    s.workouts.streak.days > 1 && [plural(s.workouts.streak.days, 'day'), 'longest training streak'],
    s.restingHr && [`${s.restingHr.restingHr} bpm`, 'lowest resting heart rate'],
  ].filter(Boolean).slice(0, 6);
}

export function headline(s) {
  if (s.sleep.count) return [`${count(s.sleep.good)} good ${s.sleep.good === 1 ? 'night' : 'nights'}.`, `${count(s.sleep.rough)} rough ${s.sleep.rough === 1 ? 'one' : 'ones'}.`];
  if (s.workouts.count) return [`${plural(s.workouts.count, 'workout')}.`, s.workouts.hours < 1 ? `${Math.round(s.workouts.hours * 60)} minutes.` : `${plural(Math.round(s.workouts.hours), 'hour')}.`];
  if (s.steps.total) return [`${bigCount(s.steps.total)}`, 'steps.'];
  return [`My ${s.year},`, 'measured.'];
}

export function drawCard(canvas, s, { size = 'post', miles = false, h24 = false, credit = '' } = {}) {
  const [w, h] = SIZES[size];
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const pad = 72, top = size === 'story' ? 210 : 72, bottom = h - (size === 'story' ? 230 : 64);
  const type = (weight, px) => { ctx.font = `${weight} ${px}px ${FONT}`; };
  // Shrinks a line until it fits, so long numbers never leave the card.
  const line = (text, x, y, weight, px, room) => {
    type(weight, px);
    while (ctx.measureText(text).width > room && px > 20) type(weight, px -= 2);
    ctx.fillText(text, x, y);
  };

  ctx.fillStyle = COLORS.ground;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.soft;
  line(`My ${s.year}, night by night`, pad, top + 30, 500, 36, w - 2 * pad);
  ctx.fillStyle = COLORS.text;
  headline(s).forEach((t, i) => line(t, pad, top + 146 + i * 104, 700, 112, w - 2 * pad));

  const figures = cardFigures(s, { miles, h24 });
  const rows = Math.ceil(figures.length / 2), rowH = 116;
  const figuresTop = bottom - 56 - rows * rowH;
  const chartTop = top + 300;
  draw(ctx, layout(s, { x: pad, y: chartTop, w: w - 2 * pad, h: figuresTop - chartTop - 44 }, { small: 24 }), { h24 });

  const half = (w - 2 * pad) / 2;
  figures.forEach(([big, label], i) => {
    const x = pad + (i % 2) * half, y = figuresTop + Math.floor(i / 2) * rowH;
    ctx.fillStyle = COLORS.text; line(big, x, y + 56, 700, 56, half - 24);
    ctx.fillStyle = COLORS.soft; line(label, x, y + 92, 500, 28, half - 24);
  });

  ctx.fillStyle = COLORS.soft;
  line(`${date(s.first)} to ${date(s.last)} ${s.year}`, pad, bottom, 500, 26, half);
  if (credit) { ctx.textAlign = 'right'; line(credit, w - pad, bottom, 500, 26, half); ctx.textAlign = 'left'; }
}
