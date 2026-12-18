import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client, InStatement } from '@libsql/client';
import { dbUjiBi, dbUjiOps } from '../db-uji';
import { muatDim } from './dim';
import { muatFunnel } from './funnel';
import { hitungAgregat, muatAgregat } from './agregat';
import type { KonteksEtl } from './jalankan';

process.env.BI_SALT = 'garam-uji';

const dasar = { pendapatan: 0, bebanOpex: 0, capex: 0, availableRoomDays: 600, occupiedRoomDays: 510, pendapatanSewa: 900000, jatuhTempo: 0, dibayar: 0, piutang: 0 };

test('hitungAgregat: 510 dari 600 kamar-hari = okupansi 85 dan RevPAR = pendapatan sewa / 600', () => {
  const r = hitungAgregat(dasar);
  assert.equal(r.okupansiPct, 85);
  assert.equal(r.revpar, 1500);
});

test('NOI mengabaikan CAPEX', () => {
  assert.equal(hitungAgregat({ ...dasar, pendapatan: 950000, bebanOpex: 600000, capex: 2000000 }).noi, 350000);
});

test('pembagi nol menghasilkan null', () => {
  const r = hitungAgregat({ ...dasar, availableRoomDays: 0, occupiedRoomDays: 0, jatuhTempo: 0 });
  assert.deepEqual([r.okupansiPct, r.revpar, r.collectionRate], [null, null, null]);
});

test('collection rate 90 bila dibayar 900 dari jatuh tempo 1000', () => {
  assert.equal(hitungAgregat({ ...dasar, jatuhTempo: 1000, dibayar: 900 }).collectionRate, 90);
});

async function siap() {
  const src = await dbUjiOps();
  const bi = await dbUjiBi();
  await src.execute("INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan) VALUES ('K1', 1, 'Standar', 1500000)");
  const k = async (hariIni = '2026-12-17'): Promise<KonteksEtl> => {
    const r = await bi.execute("INSERT INTO etl_run (sumber_id, langkah) VALUES (1, 'uji')");
    return { src, bi, sumberId: 1, locationKey: 1, hariIni, runId: Number(r.lastInsertRowid) };
  };
  await muatDim(await k());
  return { src, bi, k };
}

test('muatFunnel tidak menyimpan nama atau nomor HP', async () => {
  const { src, bi, k } = await siap();
  await src.execute("INSERT INTO leads (tanggal, nama_leads, no_hp_wa, sumber_leads, kamar_dicari, budget) VALUES ('2026-11-03', 'Siti Contoh', '081299998888', 'Instagram', 'Standar', 1200000)");
  await src.execute("INSERT INTO survey (id_survey, tanggal_survey, nama_calon_penyewa, no_hp, kamar_ditinjau) VALUES ('S1', '2026-11-05', 'Siti Contoh', '081299998888', 'Standar')");
  await src.execute("INSERT INTO booking (no_booking, tanggal_booking, nama_penyewa, no_hp, kamar_no, status_booking, sumber_leads, deposit) VALUES ('B1', '2026-11-08', 'Siti Contoh', '081299998888', '1', 'Konfirmasi', 'Instagram', 0)");
  await src.execute("INSERT INTO waiting_list (nama, nomor_whatsapp, tipe, budget_max) VALUES ('Siti Contoh', '081299998888', 'Standar', 900000)");
  await muatFunnel(await k());
  const r = (await bi.execute('SELECT tahap, tipe_kamar, budget FROM fact_funnel ORDER BY tahap')).rows;
  assert.deepEqual(r.map((x) => x.tahap), ['booking', 'lead', 'survey', 'waiting']);
  for (const t of ['fact_funnel']) {
    for (const c of (await bi.execute(`PRAGMA table_info(${t})`)).rows.map((x) => String(x.name))) {
      for (const rahasia of ['Siti Contoh', '081299998888']) {
        assert.equal(Number((await bi.execute({ sql: `SELECT COUNT(*) n FROM ${t} WHERE CAST(${c} AS TEXT) LIKE ?`, args: [`%${rahasia}%`] })).rows[0].n), 0, `${t}.${c}`);
      }
    }
  }
});

test('booking dibatalkan menjadi tahap batal dengan alasannya', async () => {
  const { src, bi, k } = await siap();
  await src.execute("INSERT INTO booking (no_booking, tanggal_booking, kamar_no, status_booking, alasan_cancel, deposit) VALUES ('B2', '2026-11-08', '1', 'Dibatalkan', 'Pindah kota', 0)");
  await muatFunnel(await k());
  const r = (await bi.execute('SELECT tahap, alasan_batal FROM fact_funnel')).rows[0];
  assert.deepEqual([r.tahap, r.alasan_batal], ['batal', 'Pindah kota']);
});

test('harga_berlaku NULL bila belum ada riwayat, terisi dari riwayat tier 1 bila ada', async () => {
  const { src, bi, k } = await siap();
  await src.execute("INSERT INTO leads (tanggal, sumber_leads, kamar_dicari, budget) VALUES ('2026-11-03', 'Instagram', 'Standar', 1200000), ('2026-12-03', 'Instagram', 'Standar', 1200000)");
  await muatFunnel(await k());
  assert.deepEqual((await bi.execute('SELECT harga_berlaku h FROM fact_funnel')).rows.map((x) => x.h), [null, null]);
  await bi.execute("INSERT INTO harga_kamar_riwayat (location_key, tipe_kamar, tier, nominal, valid_from, valid_to, asal, keyakinan) VALUES (1, 'Standar', '1', 1500000, '2026-10-01', '2026-12-01', 'log', 'tinggi'), (1, 'Standar', '1', 1600000, '2026-12-01', NULL, 'log', 'tinggi')");
  await muatFunnel(await k());
  assert.deepEqual((await bi.execute('SELECT harga_berlaku h FROM fact_funnel ORDER BY tanggal')).rows.map((x) => Number(x.h)), [1500000, 1600000]);
});

test('budget tidak masuk akal (0 atau di bawah 100 ribu) disimpan NULL', async () => {
  const { src, bi, k } = await siap();
  await src.execute("INSERT INTO leads (tanggal, sumber_leads, kamar_dicari, budget) VALUES ('2026-11-03', 'IG', 'Standar', 0), ('2026-11-04', 'IG', 'Standar', 15), ('2026-11-05', 'IG', 'Standar', 1200000)");
  await muatFunnel(await k());
  assert.deepEqual((await bi.execute('SELECT budget b FROM fact_funnel ORDER BY tanggal')).rows.map((x) => x.b === null ? null : Number(x.b)), [null, null, 1200000]);
});

const sisip = (bi: Client, tabel: string, kolom: string, rows: unknown[][]): InStatement[] =>
  rows.map((r, i) => ({ sql: `INSERT INTO ${tabel} (location_key, sumber_id, ref, ${kolom}) VALUES (1, 1, ?, ${r.map(() => '?').join(', ')})`, args: [`${tabel}:${i}:${r[0]}`, ...(r as never[])] }));

async function isiFakta(bi: Client) {
  const akun = async (kode: number) => Number((await bi.execute({ sql: 'SELECT account_key k FROM dim_account WHERE account_code = ?', args: [kode] })).rows[0].k);
  const [k4001, k4901, k4005] = [await akun(4001), await akun(4901), await akun(4005)];
  const [k5001, k1504] = [await akun(5001), await akun(1504)];
  await bi.batch([
    ...sisip(bi, 'fact_revenue', 'date_key, account_key, amount', [[20261101, k4001, 1000000], [20261101, k4901, -100000], [20261110, k4005, 50000]]),
    ...sisip(bi, 'fact_expenses', 'date_key, account_key, amount, capex_opex_flag', [[20261115, k5001, 600000, 'OPEX'], [20261120, k1504, 2000000, 'CAPEX']]),
    ...sisip(bi, 'fact_billing', 'due_date_key, amount', [[20261001, 500000], [20261101, 1000000], [20261110, 50000]]),
    ...sisip(bi, 'fact_payments', 'payment_date_key, payment_amount, due_date_key', [[20261105, 945000, 20261101]]),
    ...Array.from({ length: 600 }, (_, i): InStatement => ({
      sql: 'INSERT INTO fact_occupancy (location_key, sumber_id, ref, date_key, room_key, available_flag, occupied_flag) VALUES (1, 1, ?, ?, 1, 1, ?)',
      args: [`o${i}`, 20261101 + (i % 30), i < 510 ? 1 : 0]
    }))
  ], 'write');
}

test('muatAgregat menghitung bulan dari fakta BI', async () => {
  const { bi, k } = await siap();
  await isiFakta(bi);
  await muatAgregat(await k());
  const r = (await bi.execute("SELECT * FROM agg_bulanan WHERE bulan = '2026-11'")).rows[0];
  assert.deepEqual(
    [Number(r.pendapatan), Number(r.beban_opex), Number(r.capex), Number(r.noi), Number(r.available_room_days), Number(r.occupied_room_days), Number(r.okupansi_pct), Number(r.revpar), Number(r.collection_rate), Number(r.piutang), r.label],
    [950000, 600000, 2000000, 350000, 600, 510, 85, 1500, 90, 605000, 'actual']
  );
  assert.equal(Number(r.pendapatan_sewa), 900000);
  const bulan = (await bi.execute('SELECT bulan FROM agg_bulanan ORDER BY bulan')).rows.map((x) => x.bulan);
  assert.deepEqual(bulan, ['2026-10', '2026-11']);
});

test('muatAgregat dua kali menghasilkan jumlah baris yang sama dan melewatkan bulan depan', async () => {
  const { bi, k } = await siap();
  await isiFakta(bi);
  await bi.execute("INSERT INTO fact_revenue (location_key, sumber_id, ref, date_key, amount) VALUES (1, 1, 'depan', 20270101, 1000000)");
  await muatAgregat(await k());
  const n1 = Number((await bi.execute('SELECT COUNT(*) n FROM agg_bulanan')).rows[0].n);
  await muatAgregat(await k());
  assert.equal(Number((await bi.execute('SELECT COUNT(*) n FROM agg_bulanan')).rows[0].n), n1);
  assert.equal(Number((await bi.execute("SELECT COUNT(*) n FROM agg_bulanan WHERE bulan > '2026-12'")).rows[0].n), 0);
});

test('pembayaran dimuka dihitung ke bulan jatuh tempo, bukan bulan bayar', async () => {
  const { bi, k } = await siap();
  await bi.batch([
    ...sisip(bi, 'fact_billing', 'due_date_key, amount', [[20261201, 1000000]]),
    ...sisip(bi, 'fact_payments', 'payment_date_key, payment_amount, due_date_key', [[20261128, 1000000, 20261201]])
  ], 'write');
  await muatAgregat(await k());
  const r = (await bi.execute("SELECT bulan, collection_rate c FROM agg_bulanan ORDER BY bulan")).rows;
  assert.deepEqual(r.map((x) => [x.bulan, Number(x.c)]), [['2026-12', 100]]);
});
