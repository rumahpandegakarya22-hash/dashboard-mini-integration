import test from 'node:test';
import assert from 'node:assert/strict';
import { cagr, cukupUntukYoY, dekomposisiPendapatan, yoy, type AggBulan } from './pertumbuhan';

const baris = (bulan: string, pendapatan: number, o: Partial<AggBulan> = {}): AggBulan => ({ bulan, pendapatan, pendapatanSewa: pendapatan, bebanOpex: 0, noi: pendapatan, hariTerisi: 0, hariTersedia: 0, ...o });

test('yoy: Jan 2027 = 110 vs Jan 2026 = 100 → 10%', () => {
  const r = yoy([baris('2026-01', 100), baris('2027-01', 110)], 'pendapatan');
  assert.deepEqual(r.find((x) => x.bulan === '2027-01'), { bulan: '2027-01', nilai: 110, tahunLalu: 100, persen: 10 });
});
test('yoy: tahun lalu 0 → persen null; tanpa pasangan → tahunLalu null', () => {
  const r = yoy([baris('2026-01', 0), baris('2027-01', 50), baris('2027-02', 5)], 'pendapatan');
  assert.equal(r.find((x) => x.bulan === '2027-01')!.persen, null);
  assert.equal(r.find((x) => x.bulan === '2027-02')!.tahunLalu, null);
});
test('yoy okupansi = hariTerisi / hariTersedia × 100; tersedia 0 → null', () => {
  const r = yoy([baris('2026-01', 0, { hariTerisi: 20, hariTersedia: 40 }), baris('2027-01', 0, { hariTerisi: 0, hariTersedia: 0 })], 'okupansi');
  assert.equal(r.find((x) => x.bulan === '2026-01')!.nilai, 50);
  assert.equal(r.find((x) => x.bulan === '2027-01')!.nilai, null);
});
test('cagr', () => {
  assert.ok(Math.abs(cagr(100, 121, 2)! - 0.1) < 1e-9);
  assert.equal(cagr(0, 100, 2), null);
  assert.equal(cagr(100, 121, 0), null);
});
test('cukupUntukYoY butuh 13 bulan', () => {
  const dua = (n: number) => Array.from({ length: n }, (_, i) => baris(`${2026 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, 1));
  assert.deepEqual(cukupUntukYoY(dua(12)), { cukup: false, bulanTerkumpul: 12, dibutuhkan: 13 });
  assert.equal(cukupUntukYoY(dua(13)).cukup, true);
});
test('dekomposisi: volume 500 + tarif 550 = 1050 = selisih pendapatan', () => {
  const r = dekomposisiPendapatan({ hariTerisi: 100, pendapatanSewa: 5000 }, { hariTerisi: 110, pendapatanSewa: 6050 })!;
  assert.deepEqual([r.volume, r.tarif, r.total], [500, 550, 1050]);
  assert.equal(r.total, 6050 - 5000);
});
test('dekomposisi: hari terisi nol → null', () => {
  assert.equal(dekomposisiPendapatan({ hariTerisi: 0, pendapatanSewa: 0 }, { hariTerisi: 5, pendapatanSewa: 5 }), null);
});
