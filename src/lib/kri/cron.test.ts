import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jalankanBeruntun } from './cron';

test('satu proses gagal tidak menghentikan yang lain', async () => {
  const urutan: string[] = [];
  const r = await jalankanBeruntun({
    tagihan: async () => { urutan.push('tagihan'); throw new Error('Telegram menolak'); },
    kri: async () => { urutan.push('kri'); return { terkirim: 2 }; },
  });
  assert.deepEqual(urutan, ['tagihan', 'kri']);
  assert.equal(r.gagal, true);
  assert.deepEqual(r.hasil.tagihan, { ok: false, error: 'Telegram menolak' });
  assert.deepEqual(r.hasil.kri, { ok: true, data: { terkirim: 2 } });
});

test('semua sukses: gagal false', async () => {
  const r = await jalankanBeruntun({ a: async () => 1, b: async () => 2 });
  assert.equal(r.gagal, false);
});
