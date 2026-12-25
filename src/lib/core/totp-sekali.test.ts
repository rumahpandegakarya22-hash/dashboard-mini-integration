import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('satu kode hanya bisa dipakai sekali per akun', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
  const isi = new Set<string>();
  // Upstash palsu: SET NX menjawab "OK" untuk key baru, null bila sudah ada.
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    const hasil = (JSON.parse(init.body) as string[][]).map(([, key]) => ({ result: isi.has(key) ? null : (isi.add(key), 'OK') }));
    return new Response(JSON.stringify(hasil));
  }) as unknown as typeof fetch;
  const { kodeTotpBaru } = await import('./redis');
  assert.equal(await kodeTotpBaru('a', '123456'), true);
  assert.equal(await kodeTotpBaru('a', ' 123456 '), false);
  assert.equal(await kodeTotpBaru('b', '123456'), true);
});
test('ketiga route 2FA memakainya', () => {
  for (const r of ['verify', 'enable', 'disable']) assert.match(readFileSync(`src/app/api/totp/${r}/route.ts`, 'utf8'), /await kodeTotpBaru\(/, r);
});
