import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi } from '../db-uji';
import { muatAgg, muatBudgetProspek, muatPendapatanSegmen, muatRentangHarga } from './muat';

type Db = Awaited<ReturnType<typeof dbUjiBi>>;
const harga = (db: Db, dari: string, sampai: string | null, nominal: number, asal = 'log') =>
  db.execute({ sql: "INSERT INTO harga_kamar_riwayat (location_key, tipe_kamar, tier, nominal, valid_from, valid_to, asal, keyakinan) VALUES (1, 'Standar', '1', ?, ?, ?, ?, 'tinggi')", args: [nominal, dari, sampai, asal] });
let n = 0;
const funnel = (db: Db, tahap: string, tanggal: string, budget: number | null = null) =>
  db.execute({ sql: "INSERT INTO fact_funnel (tanggal, tahap, tipe_kamar, budget, location_key, sumber_id, ref) VALUES (?, ?, 'Standar', ?, 1, 1, ?)", args: [tanggal, tahap, budget, `r${n++}`] });

test('muatRentangHarga menghitung prospek dan booking per interval; di luar interval tidak ikut', async () => {
  const db = await dbUjiBi();
  await harga(db, '2026-01-01', '2026-03-01', 1000000); await harga(db, '2026-03-01', null, 1100000);
  for (const t of ['2026-01-10', '2026-02-10', '2026-02-20']) await funnel(db, 'lead', t);
  for (const t of ['2026-03-05', '2026-04-05']) await funnel(db, 'lead', t);
  await funnel(db, 'booking', '2026-01-15'); await funnel(db, 'booking', '2026-03-15'); await funnel(db, 'lead', '2025-12-01');
  const r = await muatRentangHarga(db, 1);
  assert.deepEqual(r.map((x) => [x.harga, x.prospek, x.booking, x.sampai]), [[1000000, 3, 1, '2026-03-01'], [1100000, 2, 1, null]]);
});
test('muatRentangHarga: dua baris asal sama periode dipilih satu (log menang atas rekonstruksi)', async () => {
  const db = await dbUjiBi();
  await harga(db, '2026-01-01', null, 1000000, 'rekonstruksi_invoice'); await harga(db, '2026-01-01', null, 1200000, 'log');
  assert.deepEqual((await muatRentangHarga(db, 1)).map((x) => x.harga), [1200000]);
});
test('muatBudgetProspek memisahkan budget valid dan tanpa budget, 90 hari terakhir', async () => {
  const db = await dbUjiBi();
  await funnel(db, 'lead', '2026-12-01', 900000); await funnel(db, 'lead', '2026-12-02', null); await funnel(db, 'lead', '2026-12-03', 0);
  await funnel(db, 'lead', '2026-01-01', 800000); await funnel(db, 'waiting', '2026-12-04', 700000);
  assert.deepEqual(await muatBudgetProspek(db, 1, 90, '2026-12-17'), { budget: [900000], tanpaBudget: 2 });
});
test('muatPendapatanSegmen menjumlahkan per segmen dari fact_rentals', async () => {
  const db = await dbUjiBi();
  await db.execute("INSERT INTO dim_tenant (tenant_hash, customer_segment) VALUES ('a', 'Mahasiswi'), ('b', NULL)");
  const sewa = (tk: number, mulai: string, akhir: string, net: number) => db.execute({ sql: "INSERT INTO fact_rentals (tenant_key, rental_start_date, rental_end_date, net_rent, location_key, sumber_id, ref) VALUES (?, ?, ?, ?, 1, 1, ?)", args: [tk, mulai, akhir, net, `s${n++}`] });
  await sewa(1, '2026-01-01', '2026-01-31', 3000000); await sewa(1, '2026-02-01', '2026-02-11', 1000000); await sewa(2, '2026-01-01', '2026-01-11', 500000);
  const r = await muatPendapatanSegmen(db, 1);
  assert.deepEqual(r.find((x) => x.segmen === 'Mahasiswi'), { segmen: 'Mahasiswi', pendapatanSewa: 4000000, hariTerisi: 40 });
  assert.deepEqual(r.find((x) => x.segmen === null), { segmen: null, pendapatanSewa: 500000, hariTerisi: 10 });
});
test('muatAgg memetakan kolom agg_bulanan', async () => {
  const db = await dbUjiBi();
  await db.execute("INSERT INTO agg_bulanan (location_key, bulan, pendapatan, pendapatan_sewa, beban_opex, noi, available_room_days, occupied_room_days) VALUES (1, '2026-11', 100, 90, 40, 60, 300, 270)");
  assert.deepEqual(await muatAgg(db, 1), [{ bulan: '2026-11', pendapatan: 100, pendapatanSewa: 90, bebanOpex: 40, noi: 60, hariTerisi: 270, hariTersedia: 300 }]);
});

test('muatRentangHarga: baris prioritas tidak berumur nol bila sumber lain berbagi valid_from', async () => {
  const db = await dbUjiBi();
  await harga(db, '2026-01-01', '2026-01-01', 1200000, 'log');
  await harga(db, '2026-01-01', null, 1000000, 'rekonstruksi_invoice');
  await funnel(db, 'lead', '2026-02-01');
  const r = await muatRentangHarga(db, 1);
  assert.deepEqual(r.map((x) => [x.harga, x.sampai, x.prospek]), [[1200000, null, 1]]);
});
