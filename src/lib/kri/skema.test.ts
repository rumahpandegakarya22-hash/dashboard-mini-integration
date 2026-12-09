import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AturanKriSkema } from './skema';

const sah = { nama: 'Servis AC', fasilitas: 'AC', jenisPerawatan: 'Pembersihan Berkala', intervalHari: 90, tanggalAwal: '2026-09-01', aktif: true };

test('menerima aturan sah dengan akanDatangHari bawaan 14', () => {
  const r = AturanKriSkema.parse(sah);
  assert.equal(r.akanDatangHari, 14);
});

test('jenisPerawatan kosong jadi null; nama dan fasilitas di-trim', () => {
  const r = AturanKriSkema.parse({ ...sah, nama: '  Servis AC ', fasilitas: ' AC ', jenisPerawatan: '  ' });
  assert.equal(r.jenisPerawatan, null);
  assert.equal(r.nama, 'Servis AC');
  assert.equal(r.fasilitas, 'AC');
});

test('menolak intervalHari tidak sah', () => {
  for (const v of [0, -1, 1.5, 3651]) assert.equal(AturanKriSkema.safeParse({ ...sah, intervalHari: v }).success, false, String(v));
});

test('menolak tanggalAwal tidak sah', () => {
  for (const v of ['2026-02-30', '09/12/2026', '']) assert.equal(AturanKriSkema.safeParse({ ...sah, tanggalAwal: v }).success, false, v);
});

test('menolak nama atau fasilitas kosong/spasi', () => {
  assert.equal(AturanKriSkema.safeParse({ ...sah, nama: '   ' }).success, false);
  assert.equal(AturanKriSkema.safeParse({ ...sah, fasilitas: '' }).success, false);
});

test('menolak akanDatangHari di luar 0-365', () => {
  assert.equal(AturanKriSkema.safeParse({ ...sah, akanDatangHari: -1 }).success, false);
  assert.equal(AturanKriSkema.safeParse({ ...sah, akanDatangHari: 366 }).success, false);
  assert.equal(AturanKriSkema.safeParse({ ...sah, akanDatangHari: 0 }).success, true);
});

test('FasilitasKriSkema: nama di-trim, 1-80 karakter', async () => {
  const { FasilitasKriSkema } = await import('./skema');
  assert.equal(FasilitasKriSkema.parse({ nama: '  Pompa Air ' }).nama, 'Pompa Air');
  assert.equal(FasilitasKriSkema.safeParse({ nama: '   ' }).success, false);
  assert.equal(FasilitasKriSkema.safeParse({ nama: 'x'.repeat(81) }).success, false);
});
