import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi } from '../db-uji';
import { daftarPeristiwa, hapusPeristiwa, tambahPeristiwa } from './peristiwa';

const p = (o: Record<string, unknown> = {}) => ({ locationKey: 1, tanggal: '2026-10-01', jenis: 'renovasi' as const, catatan: 'Cat ulang', oleh: 'owner', ...o });

test('tambah lalu daftar: urutan tanggal menurun', async () => {
  const db = await dbUjiBi();
  await tambahPeristiwa(db, p({ tanggal: '2026-01-05' }));
  await tambahPeristiwa(db, p({ tanggal: '2026-09-05', jenis: 'promosi', catatan: 'Diskon' }));
  assert.deepEqual((await daftarPeristiwa(db, 1)).map((x) => x.tanggal), ['2026-09-05', '2026-01-05']);
});
test('menolak tanggal tidak valid, catatan kosong/terlalu panjang, jenis di luar daftar', async () => {
  const db = await dbUjiBi();
  for (const o of [{ tanggal: '2026-13-40' }, { tanggal: '2026-02-30' }, { catatan: '  ' }, { catatan: 'x'.repeat(301) }, { jenis: 'lain-lain' }]) {
    await assert.rejects(tambahPeristiwa(db, p(o) as never), Error);
  }
});
test('hapus menghilangkan baris; hapus id tak ada ditolak', async () => {
  const db = await dbUjiBi();
  const id = await tambahPeristiwa(db, p());
  await hapusPeristiwa(db, id, 'owner');
  assert.deepEqual(await daftarPeristiwa(db, 1), []);
  await assert.rejects(hapusPeristiwa(db, id, 'owner'));
});
test('lokasi rencana (B) ditolak', async () => {
  await assert.rejects(tambahPeristiwa(await dbUjiBi(), p({ locationKey: 2 })), /rencana/i);
});
