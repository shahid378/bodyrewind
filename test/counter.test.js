import test from 'node:test';
import assert from 'node:assert/strict';
import { countOnce } from '../site/src/counter.js';

const fake = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const setup = (reply) => {
  const calls = [];
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, name, { value: fake(), configurable: true });
  globalThis.fetch = async (url, options = {}) => { calls.push([options.method ?? 'GET', url, options.body]); return reply(); };
  return calls;
};

test('counts once, sends nothing but the name, then only reads', async () => {
  const calls = setup(() => Response.json({ visits: 3, recaps: 2 }));
  assert.deepEqual(await countOnce('recaps'), { visits: 3, recaps: 2 });
  await countOnce('recaps');
  assert.deepEqual(calls, [['POST', '/api/count/recaps', undefined], ['GET', '/api/count', undefined]]);
});
test('a host without the counter is fine', async () => {
  setup(() => new Response('', { status: 405 }));
  assert.equal(await countOnce('visits'), null);
  setup(() => { throw new Error('offline'); });
  assert.equal(await countOnce('visits'), null);
});
