// The whole server: two running totals. It stores no addresses, no browser details,
// no times and nothing from anyone's files. Everything else on the site is a static file.
const EVENTS = ['visits', 'recaps'];
const CREATE = 'CREATE TABLE IF NOT EXISTS totals (event TEXT PRIMARY KEY, n INTEGER NOT NULL)';
const ADD = 'INSERT INTO totals VALUES (?, 1) ON CONFLICT (event) DO UPDATE SET n = n + 1';

const json = (body, maxAge = 0) => Response.json(body, {
  headers: { 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

/** Reads both totals, first adding one to `event` if there is one. */
async function totals(db, event) {
  const steps = [db.prepare(CREATE), db.prepare('SELECT event, n FROM totals')];
  if (event) steps.splice(1, 0, db.prepare(ADD).bind(event));
  const rows = (await db.batch(steps)).at(-1).results;
  return Object.fromEntries(EVENTS.map((e) => [e, rows.find((r) => r.event === e)?.n ?? 0]));
}

export async function onRequest({ request, env }) {
  const { pathname, origin } = new URL(request.url);

  if (request.method === 'POST' && pathname.startsWith('/api/count/')) {
    const event = pathname.slice('/api/count/'.length);
    if (!EVENTS.includes(event)) return new Response('Not found', { status: 404 });
    // Keeps other websites from adding to the count. A script can still fake it.
    if (request.headers.get('Origin') !== origin) return new Response('Forbidden', { status: 403 });
    return json(await totals(env.DB, event));
  }
  if (request.method === 'GET' && pathname === '/api/count') return json(await totals(env.DB), 60);
  // The format shields.io reads for the README badge.
  if (request.method === 'GET' && pathname === '/api/badge') {
    const { recaps } = await totals(env.DB);
    return json({ schemaVersion: 1, label: 'Garmin years drawn', message: recaps.toLocaleString('en-US'), color: '3f97e6' }, 300);
  }
  return new Response('Not found', { status: 404 });
}
