import { test } from 'node:test';
import assert from 'node:assert/strict';

test('health hanya memeriksa database dan Redis sekali per 30 detik', async () => {
  process.env.TURSO_DATABASE_URL = ':memory:';
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
  let periksa = 0;
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    const perintah = JSON.parse(init.body) as string[][];
    periksa += perintah.length;
    return new Response(JSON.stringify(perintah.map(() => ({ result: 'PONG' }))));
  }) as unknown as typeof fetch;
  let kini = 1_000_000;
  Date.now = () => kini;
  const { GET } = await import('../../app/api/health/route');

  const [a, b] = await Promise.all([GET(), GET()]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  kini += 29_000;
  await GET();
  assert.equal(periksa, 1);
  kini += 1_000;
  await GET();
  assert.equal(periksa, 2);
});
