import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi } from '../db-uji';
import { ambilAngkaAwal } from './angka-awal';

const baris = (bi: Awaited<ReturnType<typeof dbUjiBi>>, key: number, bulan: string, pend: number, opex: number, okup: number) =>
  bi.execute({ sql: "INSERT INTO agg_bulanan (location_key, bulan, pendapatan, beban_opex, okupansi_pct) VALUES (?, ?, ?, ?, ?)", args: [key, bulan, pend, opex, okup] });

test('lokasi rencana (B) mengembalikan null walau ada baris', async () => {
  const bi = await dbUjiBi();
  await baris(bi, 2, '2026-11', 1000, 100, 90);
  assert.equal(await ambilAngkaAwal(bi, 2), null);
});

test('lokasi tanpa data mengembalikan null', async () => {
  assert.equal(await ambilAngkaAwal(await dbUjiBi(), 1), null);
});

test('lokasi A: rata-rata bulan actual terakhir (maks 12) dan jumlah kamar/harga dari dimensi', async () => {
  const bi = await dbUjiBi();
  await baris(bi, 1, '2026-09', 30_000_000, 10_000_000, 90);
  await baris(bi, 1, '2026-10', 33_000_000, 11_000_000, 95);
  await baris(bi, 1, '2026-11', 36_000_000, 12_000_000, 100);
  await bi.execute("INSERT INTO dim_room (location_key, room_id, room_type, rentable_flag, valid_from) VALUES (1, '1', 'Standar', 1, '2026-01-01'), (1, '2', 'Standar', 1, '2026-01-01')");
  await bi.execute("INSERT INTO harga_kamar_riwayat (location_key, tipe_kamar, tier, nominal, valid_from, asal, keyakinan) VALUES (1, 'Standar', '1', 1500000, '2026-01-01', 'log', 'tinggi')");
  const a = await ambilAngkaAwal(bi, 1);
  assert.deepEqual(a, { jumlahKamar: 2, hargaRata: 1500000, pendapatanBulanan: 33_000_000, bebanBulanan: 11_000_000, okupansiPct: 95, bulanDipakai: 3 });
});
