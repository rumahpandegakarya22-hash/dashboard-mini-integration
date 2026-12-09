import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { migrasi } from '../db/migrasi';
import { anonimkanPenghuni, eksporPenghuni, penghuniKedaluwarsa } from './penghuni';

async function siap() {
  const db = createClient({ url: ':memory:' });
  await migrasi(db, process.cwd(), 'KTD');
  await db.execute("INSERT INTO kamar (id_kamar, no_kamar, status) VALUES ('KTD-1', 1, 'Terisi')");
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai, tanggal_selesasi, status) VALUES ('KTD-2001-001','Budi','1','2020-01-01','2021-01-01','Check-out')");
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai, status) VALUES ('KTD-2601-001','Sari','1','2026-01-01','Check-in')");
  await db.execute("INSERT INTO booking (no_booking, id_penghuni, nama_penyewa, no_hp, kamar_no, status_booking) VALUES ('B1','KTD-2001-001','Budi','0812',1,'Selesai')");
  return db;
}

test('anonimkan: identitas hilang, baris tetap', async () => {
  const db = await siap();
  await anonimkanPenghuni(db, 'KTD-2001-001', 'owner');
  const oh = (await db.execute("SELECT nama FROM occupancy_history WHERE id_penghuni='KTD-2001-001'")).rows[0];
  const bk = (await db.execute("SELECT nama_penyewa, no_hp FROM booking WHERE no_booking='B1'")).rows[0];
  assert.equal(oh.nama, 'Penghuni KTD-2001-001');
  assert.equal(bk.no_hp, null);
  assert.equal((await db.execute('SELECT count(*) c FROM log_hak_data')).rows[0].c, 1);
});

test('anonimkan menolak penghuni aktif', async () => {
  const db = await siap();
  await assert.rejects(() => anonimkanPenghuni(db, 'KTD-2601-001', 'owner'), /belum check-out/);
});

test('ekspor memuat baris penghuni; kedaluwarsa menemukan yang lewat 3 tahun', async () => {
  const db = await siap();
  const e = await eksporPenghuni(db, 'KTD-2001-001');
  assert.ok(e.occupancy_history?.length === 1 && e.booking?.length === 1);
  assert.deepEqual(await penghuniKedaluwarsa(db, new Date('2026-12-09')), ['KTD-2001-001']);
  await anonimkanPenghuni(db, 'KTD-2001-001', 'owner');
  assert.deepEqual(await penghuniKedaluwarsa(db, new Date('2026-12-09')), []);
});

test('retensi audit_log: isi dikosongkan >12 bulan, baris dihapus >24 bulan', async () => {
  const { terapkanRetensi, umurJam } = await import('./retensi');
  const db = await siap();
  const ins = (ts: string) => db.execute({ sql: "INSERT INTO audit_log (ts, old_data, new_data) VALUES (?, '{\"nama\":\"x\"}', '{}')", args: [ts] });
  await ins('2026-11-01 00:00:00'); await ins('2025-06-01 00:00:00'); await ins('2024-01-01 00:00:00');
  const r = await terapkanRetensi(db, new Date('2026-12-09T00:00:00Z'));
  assert.equal(r.auditDihapus, 1);
  const sisa = (await db.execute('SELECT ts, old_data FROM audit_log ORDER BY ts')).rows;
  assert.equal(sisa.length, 2);
  assert.equal(sisa[0].old_data, null);
  assert.notEqual(sisa[1].old_data, null);
  assert.equal(umurJam(null), null);
  assert.equal(Math.round(umurJam('2026-12-08T00:00:00Z', new Date('2026-12-09T00:00:00Z'))!), 24);
});
