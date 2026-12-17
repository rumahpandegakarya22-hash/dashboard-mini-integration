import test from 'node:test';
import assert from 'node:assert/strict';
import { hitungSensitivitas, hitungSkenario, SKENARIO_BAWAAN } from './skenario';
import { bangunArusKas } from './arus-kas';
import { diskontoBulanan, npv } from './metrik';
import type { InputKelayakan } from './tipe';

const input = (): InputKelayakan => ({
  nama: 'uji', horizonBulan: 24, diskontoTahunanPct: 12, pajakPersen: 0, nilaiResidu: 0,
  modal: [{ nama: 'm', nominal: 1000, bulan: 0 }],
  pendapatan: [{ nama: 'p', nilaiBulanan: 100, pertumbuhanTahunanPct: 0, mulaiBulan: 1, rampUpBulan: 0 }],
  biaya: [{ nama: 'b', nilaiBulanan: 20, pertumbuhanTahunanPct: 0, mulaiBulan: 1, persenPendapatan: 0 }],
  skenario: SKENARIO_BAWAAN
});

test('NPV optimistis > dasar > pesimistis', () => {
  const [o, d, p] = (['optimistis', 'dasar', 'pesimistis'] as const).map((n) => hitungSkenario(input(), n).npv);
  assert.ok(o > d && d > p, `${o} ${d} ${p}`);
});

test('skenario dasar sama dengan npv(bangunArusKas(...)) dan kumulatif = jumlah berjalan', () => {
  const i = input();
  const m = hitungSkenario(i, 'dasar');
  assert.equal(m.npv, npv(bangunArusKas(i, i.skenario.dasar), diskontoBulanan(12)));
  m.arus.forEach((_, k) => assert.ok(Math.abs(m.kumulatif[k] - m.arus.slice(0, k + 1).reduce((a, x) => a + x, 0)) < 1e-9));
});

test('sensitivitas: empat baris, rentang terbesar dulu, rendah <= tinggi', () => {
  const s = hitungSensitivitas(input());
  assert.equal(s.length, 4);
  assert.deepEqual(s.map((x) => x.variabel).sort(), ['biaya', 'diskonto', 'modal', 'pendapatan']);
  const rentang = s.map((x) => Math.abs(x.npvTinggi - x.npvRendah));
  assert.deepEqual([...rentang].sort((a, b) => b - a), rentang);
  for (const x of s) assert.ok(x.npvRendah <= x.npvTinggi, x.variabel);
});

test('template kosong tidak menghasilkan NaN', () => {
  const i = { ...input(), modal: [], pendapatan: [], biaya: [] };
  const m = hitungSkenario(i, 'dasar');
  assert.equal(m.npv, 0);
  assert.deepEqual([m.irrTahunan, m.paybackBulan, m.roiPct], [null, null, null]);
});
