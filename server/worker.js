// The whole server: two running totals. It stores no addresses, no browser details,
// no times and nothing from anyone's files. Everything else on the site is a static file.
import { DurableObject } from 'cloudflare:workers';

const EVENTS = ['visits', 'recaps'];

export class Counter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS totals (event TEXT PRIMARY KEY, n INTEGER NOT NULL)');
  }

  add(event) {
    this.ctx.storage.sql.exec('INSERT INTO totals VALUES (?, 1) ON CONFLICT (event) DO UPDATE SET n = n + 1', event);
    return this.totals();
  }

  totals() {
    const rows = this.ctx.storage.sql.exec('SELECT event, n FROM totals').toArray();
    return Object.fromEntries(EVENTS.map((e) => [e, rows.find((r) => r.event === e)?.n ?? 0]));
  }
}

const json = (body, maxAge = 0) => Response.json(body, {
  headers: { 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
});

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    const counter = () => env.COUNTER.get(env.COUNTER.idFromName('site'));

    if (request.method === 'POST' && pathname.startsWith('/api/count/')) {
      const event = pathname.slice('/api/count/'.length);
      if (!EVENTS.includes(event)) return new Response('Not found', { status: 404 });
      // Keeps other websites from adding to the count. A script can still fake it.
      if (request.headers.get('Origin') !== origin) return new Response('Forbidden', { status: 403 });
      return json(await counter().add(event));
    }
    if (request.method === 'GET' && pathname === '/api/count') return json(await counter().totals(), 60);
    // The format shields.io reads for the README badge.
    if (request.method === 'GET' && pathname === '/api/badge') {
      const { recaps } = await counter().totals();
      return json({ schemaVersion: 1, label: 'Garmin years drawn', message: recaps.toLocaleString('en-US'), color: '3f97e6' }, 300);
    }
    return new Response('Not found', { status: 404 });
  },
};
