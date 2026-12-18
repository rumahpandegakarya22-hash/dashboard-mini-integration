import test from 'node:test';
import assert from 'node:assert/strict';
import { buatAcak, jalankanMonteCarlo, sampel, type SpekVariabel } from './monte-carlo';
import { hitungSkenario, SKENARIO_BAWAAN } from './skenario';
import type { InputKelayakan } from './tipe';

const input = (): InputKelayakan => ({
  nama: 'uji', horizonBulan: 24, diskontoTahunanPct: 12, pajakPersen: 0, nilaiResidu: 0,
  modal: [{ nama: 'm', nominal: 1000, bulan: 0 }],
  pendapatan: [{ nama: 'p', nilaiBulanan: 100, pertumbuhanTahunanPct: 0, mulaiBulan: 1, rampUpBulan: 0 }],
  biaya: [], skenario: SKENARIO_BAWAAN
});
const spek = (min = 0.7, mode = 1, maks = 1.3): SpekVariabel[] => [{ variabel: 'pendapatanX', jenis: 'segitiga', min, mode, maks }];

test('seed sama menghasilkan hasil identik; seed berbeda berbeda', () => {
  const a = jalankanMonteCarlo(input(), spek(), { iterasi: 500, seed: 7 });
  assert.deepEqual(a, jalankanMonteCarlo(input(), spek(), { iterasi: 500, seed: 7 }));
  assert.notEqual(a.npv.rata, jalankanMonteCarlo(input(), spek(), { iterasi: 500, seed: 8 }).npv.rata);
});

test('segitiga(0,5,10): rata-rata 20.000 sampel mendekati 5 dan semua di [0,10]', () => {
  const acak = buatAcak(1);
  const s = Array.from({ length: 20000 }, () => sampel({ variabel: 'biayaX', jenis: 'segitiga', min: 0, mode: 5, maks: 10 }, acak()));
  assert.ok(Math.abs(s.reduce((a, x) => a + x, 0) / s.length - 5) < 0.1);
  assert.ok(s.every((x) => x >= 0 && x <= 10));
});

test('min = mode = maks: semua iterasi sama dengan hasil deterministik', () => {
  const r = jalankanMonteCarlo(input(), spek(1, 1, 1), { iterasi: 200, seed: 3 });
  const det = hitungSkenario(input(), 'dasar').npv;
  assert.ok(Math.abs(r.npv.p5 - det) < 1e-6 && Math.abs(r.npv.p95 - det) < 1e-6);
});

test('probNpvNegatif = 1 bila deterministik negatif dan spek degenerate', () => {
  const i = { ...input(), modal: [{ nama: 'm', nominal: 1e9, bulan: 0 }] };
  assert.equal(jalankanMonteCarlo(i, spek(1, 1, 1), { iterasi: 100, seed: 1 }).probNpvNegatif, 1);
});

test('persentil berurutan, histogram berjumlah iterasi, 20 kelas', () => {
  const r = jalankanMonteCarlo(input(), spek(), { iterasi: 1000, seed: 5 });
  assert.ok(r.npv.p5 <= r.npv.p50 && r.npv.p50 <= r.npv.p95);
  assert.equal(r.histogram.length, 20);
  assert.equal(r.histogram.reduce((a, h) => a + h.jumlah, 0), 1000);
});

test('iterasi dijepit 100..20000 dan tanpa spek tetap berjalan', () => {
  assert.equal(jalankanMonteCarlo(input(), spek(), { iterasi: 5, seed: 1 }).iterasi, 100);
  const r = jalankanMonteCarlo(input(), [], { iterasi: 100, seed: 1 });
  assert.ok(Math.abs(r.npv.min - r.npv.maks) < 1e-9);
});
