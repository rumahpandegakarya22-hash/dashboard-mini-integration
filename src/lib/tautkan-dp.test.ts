import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { tautkanDp } from './tautkan-dp';

async function dbUji() {
  const db = createClient({ url: ':memory:' });
  await db.executeMultiple(`
    CREATE TABLE booking (no_booking TEXT PRIMARY KEY, id_penghuni TEXT, nama_penyewa TEXT, kamar_no INTEGER);
    CREATE TABLE invoice_dp (id INTEGER PRIMARY KEY, id_penghuni TEXT, nama TEXT, no_kamar TEXT, tanggal_pembayaran TEXT);
    CREATE TABLE dokumen (id_dokumen TEXT PRIMARY KEY, judul TEXT);
    INSERT INTO booking VALUES ('BK-1','KTD-1','Sari  Dewi',5), ('BK-2',NULL,'Belum Masuk',6);
    INSERT INTO invoice_dp VALUES (1,NULL,'sari dewi','5','2026-12-01'), (2,NULL,'Orang Lain','5','2026-12-02'),
      (3,'KTD-0','Sari Dewi','5','2025-01-01'), (4,NULL,'Sari Dewi','7','2026-12-01');
    INSERT INTO dokumen VALUES ('A','Bukti Pembayaran DP — sari dewi (01 Des 2026)'), ('B','Bukti Pembayaran DP — Orang Lain (02 Des 2026)');
  `);
  const kolom = async (sql: string) => (await db.execute(sql)).rows.map((r) => r[0]);
  return { db, kolom };
}

test('DP dengan kamar dan nama sama ditautkan beserta judul buktinya; yang lain tidak disentuh', async () => {
  const { db, kolom } = await dbUji();
  assert.equal(await tautkanDp(db, 'BK-1'), undefined);
  assert.deepEqual(await kolom('SELECT id_penghuni FROM invoice_dp ORDER BY id'), ['KTD-1', null, 'KTD-0', null]);
  assert.deepEqual(await kolom('SELECT judul FROM dokumen ORDER BY id_dokumen'), [
    'Bukti Pembayaran DP — KTD-1 — sari dewi (01 Des 2026)',
    'Bukti Pembayaran DP — Orang Lain (02 Des 2026)'
  ]);
});

test('nama di DP tidak cocok: diberi peringatan, tidak ditautkan', async () => {
  const { db, kolom } = await dbUji();
  await db.execute('DELETE FROM invoice_dp WHERE id = 1');
  assert.match((await tautkanDp(db, 'BK-1'))!, /Orang Lain/);
  assert.deepEqual(await kolom('SELECT id_penghuni FROM invoice_dp WHERE id = 2'), [null]);
});

test('booking belum punya ID penghuni: tidak melakukan apa-apa', async () => {
  const { db } = await dbUji();
  assert.equal(await tautkanDp(db, 'BK-2'), undefined);
});
