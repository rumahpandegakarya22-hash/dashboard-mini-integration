import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUjiBi, dbUjiOps } from '../db-uji';
import { bangunDimDate, muatDim, pseudonim } from './dim';
import type { KonteksEtl } from './jalankan';

process.env.BI_SALT = 'garam-uji';

async function siap(hariIni = '2026-12-17') {
  const src = await dbUjiOps();
  const bi = await dbUjiBi();
  for (const [n, tipe] of [[1, 'Standar'], [2, 'Standar'], [3, 'Deluxe']] as const) {
    await src.execute({ sql: "INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, luas_m2, fasilitas, harga_bulan) VALUES (?, ?, ?, 12, 'AC', 1500000)", args: [`K${n}`, n, tipe] });
  }
  await src.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P-001', 'Budi Contoh', '1', '2026-01-05')");
  await src.execute("INSERT INTO booking (no_booking, id_penghuni, nama_penyewa, no_hp, deposit, sumber_leads) VALUES ('B1', 'P-001', 'Budi Contoh', '08123456789', 0, 'Instagram')");
  const k = (h = hariIni): KonteksEtl => ({ src, bi, sumberId: 1, locationKey: 1, hariIni: h, runId: 1 });
  return { src, bi, k };
}
const hitung = async (bi: Client, t: string) => Number((await bi.execute(`SELECT COUNT(*) n FROM ${t}`)).rows[0].n);

test('bangunDimDate membuat baris harian dengan kuartal dan akhir pekan', () => {
  const r = bangunDimDate('2026-12-31', '2027-01-02');
  assert.equal(r.length, 3);
  const tahunBaru = r.find((x) => x.date === '2027-01-01')!;
  assert.deepEqual([tahunBaru.date_key, tahunBaru.quarter, tahunBaru.year], [20270101, 1, 2027]);
  assert.equal(bangunDimDate('2026-12-19', '2026-12-19')[0].is_weekend, 1);
  assert.equal(bangunDimDate('2026-12-18', '2026-12-18')[0].is_weekend, 0);
});

test('pseudonim stabil, berbeda per id, menolak garam kosong', () => {
  assert.equal(pseudonim('P-001', 'g'), pseudonim('P-001', 'g'));
  assert.notEqual(pseudonim('P-001', 'g'), pseudonim('P-002', 'g'));
  assert.match(pseudonim('P-001', 'g'), /^[0-9a-f]{64}$/);
  assert.throws(() => pseudonim('P-001', ''), /garam/i);
});

test('dim_date dimulai dari tanggal tertua sumber sampai hariIni + 365', async () => {
  const { bi, k } = await siap();
  await muatDim(k());
  const r = (await bi.execute('SELECT MIN(date) a, MAX(date) b FROM dim_date')).rows[0];
  assert.deepEqual([r.a, r.b], ['2026-01-05', '2027-12-17']);
});

test('dim_room membuat versi baru saat tipe berubah', async () => {
  const { src, bi, k } = await siap();
  await muatDim(k('2026-12-17'));
  await src.execute("UPDATE kamar SET tipe_kamar = 'Premium' WHERE no_kamar = 1");
  await muatDim(k('2026-12-18'));
  const r = (await bi.execute("SELECT room_type, valid_from, valid_to FROM dim_room WHERE room_id = '1' ORDER BY valid_from")).rows;
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].room_type, r[0].valid_to], ['Standar', '2026-12-18']);
  assert.deepEqual([r[1].room_type, r[1].valid_to], ['Premium', null]);
});

test('perubahan pada hari yang sama memperbarui baris aktif, bukan versi baru', async () => {
  const { src, bi, k } = await siap();
  await muatDim(k());
  await src.execute("UPDATE kamar SET tipe_kamar = 'Premium' WHERE no_kamar = 1");
  await muatDim(k());
  const r = (await bi.execute("SELECT room_type FROM dim_room WHERE room_id = '1'")).rows;
  assert.deepEqual(r.map((x) => x.room_type), ['Premium']);
});

test('rentable_flag 0 selama ada maintenance terbuka', async () => {
  const { src, bi, k } = await siap();
  await src.execute("INSERT INTO kamar_maintenance (no_kamar, sumber, ref) VALUES ('2', 'manual', 'x')");
  await muatDim(k('2026-12-17'));
  assert.equal(Number((await bi.execute("SELECT rentable_flag f FROM dim_room WHERE room_id = '2' AND valid_to IS NULL")).rows[0].f), 0);
  await src.execute("UPDATE kamar_maintenance SET ditutup_pada = CURRENT_TIMESTAMP");
  await muatDim(k('2026-12-20'));
  const r = (await bi.execute("SELECT rentable_flag f FROM dim_room WHERE room_id = '2' ORDER BY valid_from")).rows;
  assert.deepEqual(r.map((x) => Number(x.f)), [0, 1]);
});

test('muatDim dua kali tidak menggandakan baris', async () => {
  const { bi, k } = await siap();
  await muatDim(k());
  const sebelum = [await hitung(bi, 'dim_date'), await hitung(bi, 'dim_room'), await hitung(bi, 'dim_tenant'), await hitung(bi, 'dim_account')];
  await muatDim(k());
  assert.deepEqual([await hitung(bi, 'dim_date'), await hitung(bi, 'dim_room'), await hitung(bi, 'dim_tenant'), await hitung(bi, 'dim_account')], sebelum);
  assert.ok(sebelum.every((n) => n > 0));
});

test('dim_tenant tidak memuat nama, nomor HP, atau id asli', async () => {
  const { bi, k } = await siap();
  await muatDim(k());
  const tabel = (await bi.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => String(r.name));
  for (const t of tabel) {
    for (const c of (await bi.execute(`PRAGMA table_info(${t})`)).rows.map((r) => String(r.name))) {
      for (const rahasia of ['Budi Contoh', '08123456789', 'P-001']) {
        const n = Number((await bi.execute({ sql: `SELECT COUNT(*) n FROM ${t} WHERE CAST(${c} AS TEXT) LIKE ?`, args: [`%${rahasia}%`] })).rows[0].n);
        assert.equal(n, 0, `${rahasia} ditemukan di ${t}.${c}`);
      }
    }
  }
  const t = (await bi.execute('SELECT acquisition_source FROM dim_tenant')).rows;
  assert.deepEqual(t.map((x) => x.acquisition_source), ['Instagram']);
});

test('dim_account menandai CAPEX dan OPEX', async () => {
  const { bi, k } = await siap();
  await muatDim(k());
  const f = async (kode: number) => (await bi.execute({ sql: 'SELECT capex_opex c FROM dim_account WHERE account_code = ?', args: [kode] })).rows[0].c;
  assert.equal(await f(1502), 'CAPEX');
  assert.equal(await f(5001), 'OPEX');
  assert.equal(await f(1001), null);
  assert.equal(await f(2001), null);
});

test('muatDim menolak bila BI_SALT kosong', async () => {
  const { k } = await siap();
  const asli = process.env.BI_SALT;
  delete process.env.BI_SALT;
  try { await assert.rejects(muatDim(k()), /BI_SALT/); } finally { process.env.BI_SALT = asli; }
});
