import test from 'node:test';
import assert from 'node:assert/strict';
import { ATURAN_BAWAAN, elastisitasBusur, elastisitasPerTipe, periksaKecukupan, tafsirElastisitas, type RentangHarga } from './elastisitas';

const r = (dari: string, sampai: string | null, harga: number, prospek = 25, booking = 5, tipe = 'Standar'): RentangHarga => ({ tipe, dari, sampai, harga, prospek, booking });
const empat = () => [r('2026-01-01', '2026-03-01', 1000000), r('2026-03-01', '2026-05-01', 1050000), r('2026-05-01', '2026-07-01', 1100000), r('2026-07-01', null, 1150000)];

test('elastisitasBusur titik tengah ≈ -1,105', () => {
  assert.ok(Math.abs(elastisitasBusur(1_000_000, 0.3, 1_100_000, 0.27)! + 1.105) < 0.001);
});
test('elastisitasBusur null untuk harga sama, konversi nol, atau harga nol', () => {
  assert.equal(elastisitasBusur(1000, 0.3, 1000, 0.2), null);
  assert.equal(elastisitasBusur(1000, 0, 1100, 0), null);
  assert.equal(elastisitasBusur(0, 0.3, 0, 0.2), null);
});
test('kecukupan lolos: empat rentang 25 prospek, tanpa peristiwa', () => {
  const k = periksaKecukupan(empat(), []);
  assert.deepEqual([k.cukup, k.perubahanTerkumpul, k.perubahanDibutuhkan], [true, 3, ATURAN_BAWAAN.minPerubahan]);
});
test('dua perubahan saja → tidak cukup', () => {
  const k = periksaKecukupan(empat().slice(0, 3), []);
  assert.deepEqual([k.cukup, k.perubahanTerkumpul], [false, 2]);
});
test('rentang berprospek 10 → kurangProspek dan tidak cukup', () => {
  const x = empat(); x[1].prospek = 10;
  const k = periksaKecukupan(x, []);
  assert.equal(k.cukup, false);
  assert.equal(k.kurangProspek.length, 1);
});
test('peristiwa di dalam rentang → terganggu dan tidak dihitung', () => {
  const k = periksaKecukupan(empat(), [{ tanggal: '2026-04-10' }]);
  assert.equal(k.cukup, false);
  assert.equal(k.terganggu.length, 1);
  assert.equal(k.perubahanTerkumpul, 1);
});
test('perubahan berjarak 10 hari tidak dihitung', () => {
  const x = [r('2026-01-01', '2026-01-11', 1000000), r('2026-01-11', '2026-01-21', 1050000), r('2026-01-21', '2026-01-31', 1100000), r('2026-01-31', null, 1150000)];
  assert.equal(periksaKecukupan(x, []).perubahanTerkumpul, 0);
});
test('elastisitasPerTipe: median dari tiga pasangan', () => {
  const x = [r('2026-01-01', '2026-03-01', 1000000, 100, 30), r('2026-03-01', '2026-05-01', 1100000, 100, 27), r('2026-05-01', '2026-07-01', 1200000, 100, 24), r('2026-07-01', null, 1300000, 100, 21)];
  const [t] = elastisitasPerTipe(x);
  assert.equal(t.pasangan.length, 3);
  assert.equal(t.median, [...t.pasangan.map((p) => p.e!)].sort((a, b) => a - b)[1]);
});
test('rentang tanpa prospek menghasilkan e null', () => {
  const [t] = elastisitasPerTipe([r('2026-01-01', '2026-03-01', 1000000, 0, 0), r('2026-03-01', null, 1100000, 10, 2)]);
  assert.equal(t.pasangan[0].e, null);
  assert.equal(t.median, null);
});
test('tafsir', () => {
  assert.equal(tafsirElastisitas(-1.2), 'elastis');
  assert.equal(tafsirElastisitas(-0.5), 'inelastis');
  assert.equal(tafsirElastisitas(-1), 'unitary');
  assert.equal(tafsirElastisitas(null), 'tidak terdefinisi');
});

test('harga sama antar rentang bukan perubahan harga', () => {
  const x = [r('2026-01-01', '2026-03-01', 1000000), r('2026-03-01', '2026-05-01', 1000000), r('2026-05-01', '2026-07-01', 1000000), r('2026-07-01', null, 1000000)];
  const k = periksaKecukupan(x, []);
  assert.deepEqual([k.cukup, k.perubahanTerkumpul], [false, 0]);
});
test('tipe yang tidak lolos tidak ikut tampil walau tipe lain lolos', () => {
  const lain = [r('2026-01-01', '2026-01-05', 2000000, 25, 10, 'Deluxe'), r('2026-01-05', null, 2500000, 25, 2, 'Deluxe')];
  const k = periksaKecukupan([...empat(), ...lain], []);
  assert.equal(k.cukup, true);
  assert.deepEqual(k.tipeLolos, ['Standar']);
});
