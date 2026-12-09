import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hitungKri, putaranLewat, ringkasKri, urutkanKri, type AturanKri } from './hitung';

const aturan = (o: Partial<AturanKri> = {}): AturanKri => ({
  id: 1, nama: 'Servis AC', fasilitas: 'AC', jenisPerawatan: null,
  intervalHari: 90, akanDatangHari: 14, tanggalAwal: '2026-01-01', aktif: true, ...o,
});

test('lewat: jatuh tempo sudah terlewat', () => {
  const h = hitungKri(aturan(), ['2026-09-01'], '2026-12-09');
  assert.equal(h.jatuhTempo, '2026-11-30');
  assert.equal(h.sisaHari, -9);
  assert.equal(h.status, 'lewat');
});

test('hari jatuh tempo = akan datang, bukan lewat', () => {
  const h = hitungKri(aturan(), ['2026-09-01'], '2026-11-30');
  assert.equal(h.sisaHari, 0);
  assert.equal(h.status, 'akan_datang');
});

test('batas akan datang: 14 hari masuk, 15 hari aman', () => {
  assert.equal(hitungKri(aturan(), ['2026-09-01'], '2026-11-16').status, 'akan_datang');
  assert.equal(hitungKri(aturan(), ['2026-09-01'], '2026-11-15').status, 'aman');
});

test('akanDatangHari 0: hanya hari jatuh tempo', () => {
  const a = aturan({ akanDatangHari: 0 });
  assert.equal(hitungKri(a, ['2026-09-01'], '2026-11-30').status, 'akan_datang');
  assert.equal(hitungKri(a, ['2026-09-01'], '2026-11-29').status, 'aman');
});

test('terakhir = tanggal terbaru antara tiket dan tanggalAwal', () => {
  assert.equal(hitungKri(aturan({ tanggalAwal: '2026-10-01' }), ['2026-09-01'], '2026-12-09').terakhir, '2026-10-01');
  assert.equal(hitungKri(aturan({ tanggalAwal: '2026-01-01' }), ['2026-09-01', '2026-10-15'], '2026-12-09').terakhir, '2026-10-15');
  assert.equal(hitungKri(aturan({ tanggalAwal: '2026-05-05' }), [], '2026-12-09').terakhir, '2026-05-05');
});

test('interval melintasi akhir bulan dan tahun kabisat', () => {
  assert.equal(hitungKri(aturan({ intervalHari: 1 }), ['2028-02-28'], '2028-02-28').jatuhTempo, '2028-02-29');
  assert.equal(hitungKri(aturan({ intervalHari: 1 }), ['2028-02-29'], '2028-02-29').jatuhTempo, '2028-03-01');
  assert.equal(hitungKri(aturan({ intervalHari: 30 }), ['2026-12-20'], '2026-12-20').jatuhTempo, '2027-01-19');
});

test('urutkanKri: lewat, akan datang, aman; sisaHari naik', () => {
  const hari = '2026-12-09';
  const hasil = [
    hitungKri(aturan({ id: 1, nama: 'A' }), ['2026-12-01'], hari),
    hitungKri(aturan({ id: 2, nama: 'B' }), ['2026-09-01'], hari),
    hitungKri(aturan({ id: 3, nama: 'C' }), ['2026-09-20'], hari),
    hitungKri(aturan({ id: 4, nama: 'D' }), ['2026-08-01'], hari),
  ];
  assert.deepEqual(urutkanKri(hasil).map((x) => x.aturan.nama), ['D', 'B', 'C', 'A']);
  assert.deepEqual(ringkasKri(hasil), { lewat: 2, akan_datang: 1, aman: 1 });
});

test('putaranLewat: kelipatan 7 hari', () => {
  assert.equal(putaranLewat(-1), 0);
  assert.equal(putaranLewat(-6), 0);
  assert.equal(putaranLewat(-7), 1);
  assert.equal(putaranLewat(-13), 1);
  assert.equal(putaranLewat(-14), 2);
});
