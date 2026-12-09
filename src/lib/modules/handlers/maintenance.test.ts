import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cocokkanFasilitas, fasilitasDariForm, wajibTanggalSelesai } from './maintenance';

const AKTIF = ['AC', 'Genset'];

test('fasilitasDariForm: pilihan dari daftar dipakai, nama disamakan dengan daftar', () => {
  assert.equal(fasilitasDariForm({ fasilitasItem: 'AC' }, AKTIF), 'AC');
  assert.equal(fasilitasDariForm({ fasilitasItem: ' ac ' }, AKTIF), 'AC');
});

test('fasilitasDariForm: di luar daftar atau kosong ditolak (tidak ada teks bebas)', () => {
  assert.throws(() => fasilitasDariForm({ fasilitasItem: 'Pompa Air' }, AKTIF), /daftar fasilitas KRI/);
  assert.throws(() => fasilitasDariForm({ fasilitasItem: 'Lainnya', fasilitasLainnya: 'Pompa Air' }, AKTIF), /daftar fasilitas KRI/);
  assert.throws(() => fasilitasDariForm({ fasilitasItem: '' }, AKTIF), /Fasilitas/);
});

test('wajibTanggalSelesai: Selesai tanpa tanggal ditolak', () => {
  assert.throws(() => wajibTanggalSelesai('Selesai', ''), /Tanggal Selesai wajib diisi bila status Selesai/);
  assert.throws(() => wajibTanggalSelesai('Selesai', undefined), /Tanggal Selesai wajib/);
});

test('wajibTanggalSelesai: Selesai bertanggal sah diterima, format salah ditolak', () => {
  assert.equal(wajibTanggalSelesai('Selesai', '2026-12-01'), '2026-12-01');
  assert.throws(() => wajibTanggalSelesai('Selesai', '01/12/2026'));
});

test('wajibTanggalSelesai: status lain boleh kosong atau terisi', () => {
  assert.equal(wajibTanggalSelesai('Proses', ''), null);
  assert.equal(wajibTanggalSelesai('Tertunda', '2026-12-01'), '2026-12-01');
});

test('cocokkanFasilitas: nama daftar bila cocok, kosong bila teks lama tidak ada di daftar', () => {
  assert.equal(cocokkanFasilitas('ac ', ['AC']), 'AC');
  assert.equal(cocokkanFasilitas('Lampu Koridor Lt.1', ['AC']), '');
});
