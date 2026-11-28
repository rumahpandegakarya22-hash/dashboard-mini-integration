import test from 'node:test';
import assert from 'node:assert/strict';
import { tataLetak } from './tata-letak';
import type { SpekGrafik } from './susun';

const spek = (s: Partial<SpekGrafik>): SpekGrafik => ({
  id: 'x', judul: 'X', kategori: ['a', 'b', 'c'], batang: [], garis: [], sumbuX: 'x', sumbuY: 'y', satuan: 'angka',
  tabel: { kolom: [], baris: [] }, kosong: false, ...s,
});

test('histogram: batang menempel, sumbu Y dari nol dengan langkah bulat', () => {
  const t = tataLetak(spek({ rapat: true, batang: [{ nama: 'f', nilai: [1, 3, 2] }] }), 600, 260);
  const [a, b] = t.batang;
  assert.ok(Math.abs(a.x + a.w - b.x) < 0.01);
  assert.deepEqual(t.tikY.map((x) => x.kiri), ['0', '1', '2', '3']);
  assert.equal(t.tikY[0].y, t.plot.y1);
});

test('batang bertumpuk: segmen disusun dari bawah', () => {
  const t = tataLetak(spek({ batang: [{ nama: 'p', nilai: [2, 0, 0] }, { nama: 'q', nilai: [3, 0, 0] }] }), 600, 260);
  assert.equal(t.batang.length, 2);
  assert.ok(Math.abs(t.batang[1].y + t.batang[1].h - t.batang[0].y) < 0.01);
});

test('pareto: sumbu kanan 0-100 persen, garis 80 %, titik terakhir di puncak', () => {
  const t = tataLetak(spek({ paretoPersen: true, maksY: 10, batang: [{ nama: 'n', nilai: [6, 3, 1] }], garis: [{ nama: 'k', nilai: [6, 9, 10] }] }), 600, 260);
  assert.deepEqual(t.tikY.map((x) => x.kanan), ['0%', '20%', '40%', '60%', '80%', '100%']);
  assert.equal(t.y80, t.tikY[4].y);
  assert.equal(t.garis[0].titik[2].y, t.plot.y0);
});

test('garis: nilai kosong memutus garis, bukan turun ke nol', () => {
  const t = tataLetak(spek({ garis: [{ nama: 'g', nilai: [1, null, 2] }] }), 600, 260);
  assert.equal(t.garis[0].segmen.length, 2);
  assert.equal(t.garis[0].titik.length, 2);
});

test('layar sempit dengan 24 bulan: label X dijarangkan', () => {
  const kategori = Array.from({ length: 24 }, (_, i) => `Bln ${i}`);
  const t = tataLetak(spek({ kategori, batang: [{ nama: 'n', nilai: kategori.map(() => 1) }] }), 320, 260);
  assert.ok(t.putarX);
  assert.ok(t.tikX.length < 24);
});
