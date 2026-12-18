import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi, dbUjiOps } from '../db-uji';
import { muatDim } from './dim';
import { muatSegmen } from './segmen';
import type { KonteksEtl } from './jalankan';

process.env.BI_SALT = 'garam-uji';

async function siap() {
  const src = await dbUjiOps();
  const bi = await dbUjiBi();
  await src.execute("INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan) VALUES ('K1', 1, 'Standar', 1500000)");
  await src.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P-001', 'Budi Contoh', '1', '2026-01-05'), ('P-002', 'Ani Contoh', '1', '2026-02-05')");
  await src.execute("INSERT INTO booking (no_booking, id_penghuni, nama_penyewa, no_hp, deposit) VALUES ('B1', 'P-001', 'Budi Contoh', '0811', 0), ('B2', 'P-002', 'Ani Contoh', '0822', 0)");
  const k: KonteksEtl = { src, bi, sumberId: 1, locationKey: 1, hariIni: '2026-12-17', runId: 1 };
  await muatDim(k);
  return { src, bi, k };
}
const daftar = (src: Awaited<ReturnType<typeof siap>>['src'], booking: string, kerja: string) => src.execute({
  sql: `INSERT INTO tr_pendaftaran (no_booking, email, nama_lengkap, no_hp, no_kamar, rencana_masuk, pekerjaan, institusi, darurat1_nama, darurat1_nomor, darurat1_relasi, jumlah_gadget, url_identitas, url_bukti_dp)
        VALUES (?, 'x@contoh.id', 'Budi Contoh', '62811', '1', '2026-01-05', ?, 'Universitas Rahasia', 'Ibu', '62899', 'Ibu', 1, 'u', 'u')`,
  args: [booking, kerja]
});
const segmenDari = async (bi: Awaited<ReturnType<typeof siap>>['bi']) => (await bi.execute('SELECT customer_segment s FROM dim_tenant ORDER BY tenant_key')).rows.map((r) => r.s);

test('segmen terisi dari pekerjaan pendaftaran; penghuni tanpa pendaftaran tetap NULL', async () => {
  const { src, bi, k } = await siap();
  await daftar(src, 'B1', 'Mahasiswi');
  await muatSegmen(k);
  assert.deepEqual(await segmenDari(bi), ['Mahasiswi', null]);
});

test('dijalankan dua kali tidak menggandakan baris dan tidak menyalin data pribadi', async () => {
  const { src, bi, k } = await siap();
  await daftar(src, 'B1', 'Karyawati');
  await muatSegmen(k); await muatSegmen(k);
  assert.equal(Number((await bi.execute('SELECT COUNT(*) n FROM dim_tenant')).rows[0].n), 2);
  for (const t of (await bi.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => String(r.name))) {
    for (const c of (await bi.execute(`PRAGMA table_info(${t})`)).rows.map((r) => String(r.name))) {
      assert.ok(!['institusi', 'program_studi', 'asal_daerah'].includes(c), `${t}.${c}`);
      assert.equal(Number((await bi.execute({ sql: `SELECT COUNT(*) n FROM ${t} WHERE CAST(${c} AS TEXT) LIKE ?`, args: ['%Universitas Rahasia%'] })).rows[0].n), 0, `${t}.${c}`);
    }
  }
});
