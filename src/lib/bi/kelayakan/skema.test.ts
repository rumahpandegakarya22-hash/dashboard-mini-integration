import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInput } from './skema';
import type { InputKelayakan } from './tipe';

const p = { pendapatanX: 1, biayaX: 1, modalX: 1, geserMulaiBulan: 0 };
const valid = (): InputKelayakan => ({
  nama: 'uji', horizonBulan: 60, diskontoTahunanPct: 12, pajakPersen: 0, nilaiResidu: 0, modal: [], pendapatan: [], biaya: [],
  skenario: { optimistis: { ...p }, dasar: { ...p }, pesimistis: { ...p } }
});

test('input valid lolos', () => assert.equal(parseInput(valid()).ok, true));
test('horizonBulan 0 ditolak', () => assert.equal(parseInput({ ...valid(), horizonBulan: 0 }).ok, false));
test('horizon di atas 180 ditolak', () => assert.equal(parseInput({ ...valid(), horizonBulan: 181 }).ok, false));
test('51 item ditolak', () => {
  const m = Array.from({ length: 51 }, () => ({ nama: 'x', nominal: 1, bulan: 0 }));
  assert.equal(parseInput({ ...valid(), modal: m }).ok, false);
});
test('NaN dan Infinity ditolak', () => {
  assert.equal(parseInput({ ...valid(), nilaiResidu: NaN }).ok, false);
  assert.equal(parseInput({ ...valid(), nilaiResidu: Infinity }).ok, false);
});
test('diskonto dan pajak di luar 0-100 ditolak; faktor skenario di luar 0-5 ditolak', () => {
  assert.equal(parseInput({ ...valid(), diskontoTahunanPct: 101 }).ok, false);
  assert.equal(parseInput({ ...valid(), pajakPersen: -1 }).ok, false);
  const v = valid(); v.skenario.dasar.pendapatanX = 6;
  assert.equal(parseInput(v).ok, false);
});
test('field asing ditolak', () => assert.equal(parseInput({ ...valid(), aneh: 1 }).ok, false));
