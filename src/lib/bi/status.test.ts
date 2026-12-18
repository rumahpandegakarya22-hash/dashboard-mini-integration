import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUjiBi } from './db-uji';
import { LANGKAH } from './etl/jalankan';
import { BATAS_BASI_HARI, cobaMulai, statusBasi, terakhirDiperbarui } from './status';

test('statusBasi: tidak pernah diperbarui dianggap basi', () => {
  assert.deepEqual(statusBasi(null, '2026-12-17'), { basi: true, hari: null });
  assert.equal(BATAS_BASI_HARI, 7);
});

test('statusBasi: 7 hari belum basi, 8 hari basi', () => {
  assert.deepEqual(statusBasi('2026-12-10 03:00:00', '2026-12-17'), { basi: false, hari: 7 });
  assert.deepEqual(statusBasi('2026-12-09 23:59:59', '2026-12-17'), { basi: true, hari: 8 });
  assert.deepEqual(statusBasi('2026-12-17 01:00:00', '2026-12-17'), { basi: false, hari: 0 });
});

const catat = (bi: Client, langkah: string, status: string, selesai: string | null) =>
  bi.execute({ sql: 'INSERT INTO etl_run (sumber_id, langkah, status, selesai) VALUES (1, ?, ?, ?)', args: [langkah, status, selesai] });

test('terakhirDiperbarui: waktu langkah paling lama bila semua langkah ok', async () => {
  const bi = await dbUjiBi();
  for (const [i, l] of LANGKAH.entries()) await catat(bi, l.id, 'ok', `2026-12-1${i % 8} 10:00:00`);
  assert.equal(await terakhirDiperbarui(bi), '2026-12-10 10:00:00');
});

test('terakhirDiperbarui: null bila ada langkah yang belum pernah jalan atau terakhir gagal', async () => {
  const bi = await dbUjiBi();
  assert.equal(await terakhirDiperbarui(bi), null);
  for (const l of LANGKAH) await catat(bi, l.id, 'ok', '2026-12-15 10:00:00');
  await catat(bi, 'sewa', 'gagal', '2026-12-16 10:00:00');
  assert.equal(await terakhirDiperbarui(bi), null);
  await catat(bi, 'sewa', 'ok', '2026-12-16 11:00:00');
  assert.equal(await terakhirDiperbarui(bi), '2026-12-15 10:00:00');
});

test('cobaMulai menolak bila ada langkah berjalan kurang dari 5 menit lalu', async () => {
  const bi = await dbUjiBi();
  await bi.execute("INSERT INTO etl_run (sumber_id, langkah, status, mulai) VALUES (1, 'dim', 'jalan', datetime('now', '-1 minutes'))");
  assert.equal(await cobaMulai(bi), false);
});

test('cobaMulai menutup langkah yang tergantung lebih dari 5 menit sebagai gagal', async () => {
  const bi = await dbUjiBi();
  await bi.execute("INSERT INTO etl_run (sumber_id, langkah, status, mulai) VALUES (1, 'dim', 'jalan', datetime('now', '-6 minutes'))");
  assert.equal(await cobaMulai(bi), true);
  const r = (await bi.execute('SELECT status, selesai FROM etl_run')).rows[0];
  assert.deepEqual([r.status, r.selesai !== null], ['gagal', true]);
});

import { dbUjiOps } from './db-uji';
import { jalankanLangkah } from './etl/jalankan';
import { langkahBermasalah, terakhirBerhasil } from './status';

test('jalankanLangkah menolak mulai bila ada langkah berjalan (pemeriksaan dan penyisipan satu pernyataan)', async () => {
  const [bi, src] = [await dbUjiBi(), await dbUjiOps()];
  await bi.execute("INSERT INTO etl_run (sumber_id, langkah, status) VALUES (1, 'dim', 'jalan')");
  await assert.rejects(jalankanLangkah('harga', { src, bi, sumberId: 1, hariIni: '2026-12-17' }), /sedang berjalan/);
  assert.equal(Number((await bi.execute('SELECT COUNT(*) n FROM etl_run')).rows[0].n), 1);
});

test('terakhirBerhasil dan langkahBermasalah menunjukkan data lama dan langkah yang berhenti', async () => {
  const bi = await dbUjiBi();
  assert.equal(await terakhirBerhasil(bi), null);
  await catat(bi, 'dim', 'ok', '2026-12-10 10:00:00');
  await bi.execute("INSERT INTO etl_run (sumber_id, langkah, status, pesan, selesai) VALUES (1, 'keuangan', 'berhenti', 'Skema sumber berubah', '2026-12-11 10:00:00')");
  assert.equal(await terakhirBerhasil(bi), '2026-12-10 10:00:00');
  assert.deepEqual(await langkahBermasalah(bi), [{ langkah: 'keuangan', pesan: 'Skema sumber berubah' }]);
  await catat(bi, 'keuangan', 'ok', '2026-12-12 10:00:00');
  assert.deepEqual(await langkahBermasalah(bi), []);
});
