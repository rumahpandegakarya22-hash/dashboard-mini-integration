import test from 'node:test';
import assert from 'node:assert/strict';
import { bangunArusKas } from './arus-kas';
import type { InputKelayakan, ParamSkenario } from './tipe';

const DASAR: ParamSkenario = { pendapatanX: 1, biayaX: 1, modalX: 1, geserMulaiBulan: 0 };
const kosong = (o: Partial<InputKelayakan> = {}): InputKelayakan => ({
  nama: 'uji', horizonBulan: 3, diskontoTahunanPct: 12, pajakPersen: 0, nilaiResidu: 0, modal: [], pendapatan: [], biaya: [],
  skenario: { optimistis: DASAR, dasar: DASAR, pesimistis: DASAR }, ...o
});
const pend = (o = {}) => ({ nama: 'sewa', nilaiBulanan: 100, pertumbuhanTahunanPct: 0, mulaiBulan: 1, rampUpBulan: 0, ...o });
const modal = (o = {}) => ({ nama: 'renovasi', nominal: 250, bulan: 0, ...o });

test('modal bulan 0 dan pendapatan datar', () => {
  assert.deepEqual(bangunArusKas(kosong({ modal: [modal()], pendapatan: [pend()] }), DASAR), [-250, 100, 100, 100]);
});

test('ramp-up 2 bulan: bulan 1 = 50, bulan 2 = 100', () => {
  const a = bangunArusKas(kosong({ pendapatan: [pend({ rampUpBulan: 2 })] }), DASAR);
  assert.deepEqual(a.slice(1), [50, 100, 100]);
});

test('pertumbuhan 12% per tahun: bulan 13 = 112', () => {
  const a = bangunArusKas(kosong({ horizonBulan: 13, pendapatan: [pend({ pertumbuhanTahunanPct: 12 })] }), DASAR);
  assert.equal(a[12], 100);
  assert.ok(Math.abs(a[13] - 112) < 1e-9);
});

test('biaya persen pendapatan 10% menjadi 90; pajak 25% atas laba menjadi 67,5', () => {
  const biaya = [{ nama: 'b', nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, persenPendapatan: 10 }];
  assert.equal(bangunArusKas(kosong({ pendapatan: [pend()], biaya }), DASAR)[1], 90);
  assert.equal(bangunArusKas(kosong({ pendapatan: [pend()], biaya, pajakPersen: 25 }), DASAR)[1], 67.5);
});

test('nilai residu hanya di bulan terakhir', () => {
  assert.deepEqual(bangunArusKas(kosong({ nilaiResidu: 500 }), DASAR), [0, 0, 0, 500]);
});

test('faktor skenario: pendapatanX, modalX, geserMulaiBulan', () => {
  const i = kosong({ modal: [modal()], pendapatan: [pend()] });
  assert.equal(bangunArusKas(i, { ...DASAR, pendapatanX: 0.5 })[1], 50);
  assert.equal(bangunArusKas(i, { ...DASAR, modalX: 2 })[0], -500);
  assert.deepEqual(bangunArusKas(i, { ...DASAR, geserMulaiBulan: 1 }), [-250, 0, 100, 100]);
});

test('input kosong menghasilkan nol sepanjang horizon + 1', () => {
  assert.deepEqual(bangunArusKas(kosong({ horizonBulan: 5 }), DASAR), [0, 0, 0, 0, 0, 0]);
});

test('biaya persen pendapatan mengikuti pendapatan setelah faktor skenario', () => {
  const biaya = [{ nama: 'b', nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, persenPendapatan: 10 }];
  assert.equal(bangunArusKas(kosong({ pendapatan: [pend()], biaya }), { ...DASAR, pendapatanX: 0.5 })[1], 45);
});
