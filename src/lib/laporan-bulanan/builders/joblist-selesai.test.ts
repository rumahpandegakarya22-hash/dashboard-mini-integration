import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { ambilJoblistSelesai, hitungJoblistBelum } from './joblist-selesai';
import { getJoblist, getPengajuan, putuskanWo } from '../../joblist';

const juni = { dari: '2026-06-01', sampai: '2026-06-30', label: 'Juni 2026' } as Parameters<typeof ambilJoblistSelesai>[1];

async function dbUji() {
  const db = createClient({ url: ':memory:' });
  await db.execute(`CREATE TABLE work_orders (id INTEGER PRIMARY KEY, tanggal_input TEXT, petugas TEXT, divisi_asal TEXT, lokasi_item TEXT,
    kategori TEXT, deskripsi TEXT, prioritas TEXT, tujuan_divisi TEXT, target_deadline TEXT, catatan TEXT, bukti_foto_url TEXT,
    pic TEXT, completed_by TEXT, status TEXT, nominal INTEGER, ref_tiket TEXT, updated_at TEXT,
    keputusan TEXT, alasan_keputusan TEXT)`);
  const isi = (id: number, tujuan: string, status: string, prioritas: string, diubah: string, input = '2026-06-02') =>
    db.execute({
      sql: `INSERT INTO work_orders (id, tanggal_input, lokasi_item, deskripsi, prioritas, tujuan_divisi, status, updated_at)
            VALUES (?, ?, 'L', 'D', ?, ?, ?, ?)`,
      args: [id, input, prioritas, tujuan, status, diubah],
    });
  await isi(1, 'Cleaning', 'Complete', 'Rendah', '2026-05-31 18:00:00'); // 1 Juni WIB
  await isi(2, 'Cleaning', 'Complete', 'Rendah', '2026-06-30 18:00:00'); // 1 Juli WIB
  await isi(3, 'Maintenance', 'Pending', 'Sedang', '2026-06-02 00:00:00');
  await isi(4, 'Admin', 'Pending', 'Tinggi', '2026-06-02 00:00:00');
  await isi(5, 'Owner', 'Pending', 'Rendah', '2026-06-02 00:00:00');
  const kini = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await isi(6, 'Cleaning', 'Complete', 'Darurat', kini);
  return db;
}

test('selesai dihitung menurut tanggal WIB saat diselesaikan', async () => {
  const db = await dbUji();
  assert.deepEqual((await ambilJoblistSelesai(['Cleaning'], juni, db)).map((r) => [r.id, r.tanggal]).filter(([id]) => id !== 6), [[1, '2026-06-01']]);
  assert.equal(await hitungJoblistBelum(['Maintenance', 'Cleaning'], juni, db), 1);
});

test('beranda: selesai lebih dari 7 hari hilang; Owner memantau yang prioritas tinggi plus tugasnya', async () => {
  const db = await dbUji();
  const id = async (p: Promise<{ id: number }[]>) => (await p).map((r) => r.id).sort();
  assert.deepEqual(await id(getJoblist(['Cleaning'], false, db)), [6]);
  assert.deepEqual(await id(getJoblist(['Owner'], true, db)), [4, 5, 6]);
});

test('pantauan Owner: ikut yang H-2 atau lewat deadline, apa pun prioritasnya', async () => {
  const db = await dbUji();
  await db.execute('DELETE FROM work_orders');
  const hari = (n: number) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  for (const [id, n] of [[1, -3], [2, 0], [3, 2], [4, 3]]) {
    await db.execute({
      sql: "INSERT INTO work_orders (id, tujuan_divisi, status, prioritas, target_deadline) VALUES (?, 'Cleaning', 'Pending', 'Rendah', ?)",
      args: [id, hari(n)],
    });
  }
  const rows = await getJoblist(['Owner'], true, db);
  assert.deepEqual(rows.map((r) => [r.id, r.sisaHari]).sort(), [[1, -3], [2, 0], [3, 2]]);
});

test('keputusan Owner: hanya Owner, penolakan wajib beralasan, sekali saja; pengirim melihat hasilnya', async () => {
  const db = await dbUji();
  await db.execute("UPDATE work_orders SET divisi_asal = 'Admin' WHERE id = 5");
  await assert.rejects(putuskanWo(5, 'Disetujui', '', 'admin', 'A', db), /Owner/);
  await assert.rejects(putuskanWo(5, 'Ditolak', '  ', 'owner', 'O', db), /Alasan/);
  assert.equal(await putuskanWo(3, 'Disetujui', '', 'owner', 'O', db), false); // bukan WO untuk Owner
  assert.equal(await putuskanWo(5, 'Ditolak', 'Anggaran habis', 'owner', 'O', db), true);
  assert.equal(await putuskanWo(5, 'Disetujui', '', 'owner', 'O', db), false);
  assert.deepEqual((await getPengajuan(['Admin'], db)).map((r) => [r.id, r.status, r.keputusan, r.alasan]), [[5, 'Complete', 'Ditolak', 'Anggaran habis']]);
  assert.deepEqual(await getPengajuan(['Finance'], db), []);
});
