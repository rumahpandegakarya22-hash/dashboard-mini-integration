import test from 'node:test';
import assert from 'node:assert/strict';
import { distribusi, pareto } from './statistik';

// Data latihan Kuliah Manajemen Jilid 1 Bab 3.2: lama tinggal 12 mantan penghuni (bulan).
const LAMA = [3, 6, 8, 10, 11, 12, 12, 14, 18, 22, 24, 40];

test('distribusi data bulat: Sturges, lebar bulat, semua data masuk kelas', () => {
  const d = distribusi(LAMA, true)!;
  assert.equal(d.n, 12);
  assert.equal(d.mean, 15);
  assert.equal(d.median, 12);
  assert.equal(d.lebar, 8); // k = ceil(1 + 3,322 log10 12) = 5; ceil(38 / 5) = 8
  assert.deepEqual(d.kelas.map((k) => k.label), ['3–10', '11–18', '19–26', '27–34', '35–42']);
  assert.deepEqual(d.kelas.map((k) => k.f), [4, 5, 2, 0, 1]);
});

test('distribusi data kontinu: batas bawah masuk kelas, batas atas tidak', () => {
  const d = distribusi([0.5, 1, 2, 4, 5, 6, 8, 30], false)!;
  assert.equal(d.lebar, 10); // k = 4; 29,5 / 4 = 7,4 -> dibulatkan ke 10
  assert.deepEqual(d.kelas.map((k) => k.label), ['0 – <10', '10 – <20', '20 – <30', '30 – <40']);
  assert.deepEqual(d.kelas.map((k) => k.f), [7, 0, 0, 1]);
});

test('distribusi: kosong null, satu nilai tetap satu kelas', () => {
  assert.equal(distribusi([], true), null);
  assert.deepEqual(distribusi([21, 21], true)!.kelas, [{ label: '21', f: 2 }]);
  assert.equal(distribusi([3, 3], false)!.kelas.length, 1);
});

test('pareto: urut turun, Lainnya terakhir walau besar, kumulatif sampai 100', () => {
  const r = pareto([['AC', 5], ['Air', 20], ['Lainnya', 50], ['Listrik', 25], ['Nol', 0]]);
  assert.deepEqual(r.map((x) => x.label), ['Listrik', 'Air', 'AC', 'Lainnya']);
  assert.deepEqual(r.map((x) => x.kumulatif), [25, 45, 50, 100]);
  assert.equal(r.at(-1)!.persenKumulatif, 100);
});

test('pareto: lebih dari batas digabung ke Lainnya', () => {
  const r = pareto([['a', 5], ['b', 4], ['c', 3], ['d', 2], ['e', 1]], 3);
  assert.deepEqual(r.map((x) => [x.label, x.nilai]), [['a', 5], ['b', 4], ['Lainnya', 6]]);
  assert.deepEqual(pareto([]), []);
});
