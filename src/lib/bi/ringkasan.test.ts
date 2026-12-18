import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi } from './db-uji';
import { ambilBulanan, gabungBulanan, type AggRow } from './ringkasan';
import { ambilLokasi, bacaPilihan } from './lokasi';

const baris = (over: Partial<AggRow>): AggRow => ({
  locationKey: 1, bulan: '2026-11', pendapatan: 1000, bebanOpex: 400, capex: 0, noi: 600, availableRoomDays: 600, occupiedRoomDays: 510,
  okupansiPct: 85, revpar: 1500, collectionRate: 90, piutang: 0, ...over
});

test('gabungBulanan menjumlahkan lokasi per bulan dan menghitung ulang rasio', () => {
  const r = gabungBulanan([
    baris({}),
    baris({ locationKey: 2, pendapatan: 500, bebanOpex: 100, noi: 400, availableRoomDays: 400, occupiedRoomDays: 200, okupansiPct: 50, revpar: 1000, collectionRate: 80 })
  ]);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].pendapatan, r[0].bebanOpex, r[0].noi, r[0].availableRoomDays, r[0].occupiedRoomDays], [1500, 500, 1000, 1000, 710]);
  assert.equal(r[0].okupansiPct, 71);
  assert.equal(r[0].revpar, (1500 * 600 + 1000 * 400) / 1000);
  assert.equal(r[0].collectionRate, null);
});

test('gabungBulanan satu lokasi mempertahankan collection rate, urut bulan terbaru dulu', () => {
  const r = gabungBulanan([baris({ bulan: '2026-10' }), baris({ bulan: '2026-11' })]);
  assert.deepEqual(r.map((x) => x.bulan), ['2026-11', '2026-10']);
  assert.equal(r[0].collectionRate, 90);
});

const isi = async (bi: Awaited<ReturnType<typeof dbUjiBi>>, key: number, bulan: string, pendapatan: number) =>
  bi.execute({ sql: "INSERT INTO agg_bulanan (location_key, bulan, pendapatan, available_room_days, occupied_room_days) VALUES (?, ?, ?, 600, 510)", args: [key, bulan, pendapatan] });

test('ambilBulanan: lokasi rencana tidak menghasilkan angka, gabungan hanya lokasi operasional', async () => {
  const bi = await dbUjiBi();
  await isi(bi, 1, '2026-11', 1000);
  await isi(bi, 2, '2026-11', 999999);
  const daftar = await ambilLokasi(bi);
  assert.deepEqual(await ambilBulanan(bi, bacaPilihan('B', daftar), daftar), []);
  const semua = await ambilBulanan(bi, bacaPilihan(undefined, daftar), daftar);
  assert.deepEqual(semua.map((x) => x.pendapatan), [1000]);
  assert.deepEqual((await ambilBulanan(bi, bacaPilihan('A', daftar), daftar)).map((x) => x.pendapatan), [1000]);
});

test('ambilBulanan membatasi 12 bulan terbaru', async () => {
  const bi = await dbUjiBi();
  for (let m = 1; m <= 12; m++) await isi(bi, 1, `2025-${String(m).padStart(2, '0')}`, 1);
  for (let m = 1; m <= 3; m++) await isi(bi, 1, `2026-${String(m).padStart(2, '0')}`, 1);
  const daftar = await ambilLokasi(bi);
  const r = await ambilBulanan(bi, bacaPilihan('A', daftar), daftar);
  assert.equal(r.length, 12);
  assert.equal(r[0].bulan, '2026-03');
});
