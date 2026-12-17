import test from 'node:test';
import assert from 'node:assert/strict';
import { bandingSegmen, kurvaKemauanMembayar, posisiHarga } from './harga-segmen';

test('kurva: harga 1.000.000 dari 4 budget → 50%; budget 0 dan NaN dibuang; kosong → []', () => {
  assert.deepEqual(kurvaKemauanMembayar([800000, 900000, 1000000, 1200000], [1000000]), [{ harga: 1000000, persen: 50 }]);
  assert.equal(kurvaKemauanMembayar([0, NaN, 1000000], [1000000])[0].persen, 100);
  assert.deepEqual(kurvaKemauanMembayar([], [1000000]), []);
});
test('posisiHarga: 5 sampel → tidak cukup, angka null', () => {
  assert.deepEqual(posisiHarga(1000000, Array(5).fill(900000)), { n: 5, cukup: false, persenMampu: null, medianBudget: null, selisihMedianPct: null });
});
test('posisiHarga: 20 sampel 900.000, harga 1.000.000', () => {
  const r = posisiHarga(1000000, Array(20).fill(900000));
  assert.deepEqual([r.cukup, r.persenMampu, r.medianBudget], [true, 0, 900000]);
  assert.ok(Math.abs(r.selisihMedianPct! - 11.1111) < 0.001);
});
test('bandingSegmen: porsi, nama tak diketahui, tarif null bila 0 hari', () => {
  const r = bandingSegmen([{ segmen: 'Karyawati', pendapatanSewa: 600, hariTerisi: 60 }, { segmen: null, pendapatanSewa: 400, hariTerisi: 40 }, { segmen: 'Mahasiswi', pendapatanSewa: 0, hariTerisi: 0 }]);
  assert.deepEqual(r.map((x) => [x.segmen, x.porsiPct, x.tarifPerHari]), [['Karyawati', 60, 10], ['Tidak diketahui', 40, 10], ['Mahasiswi', 0, null]]);
});
