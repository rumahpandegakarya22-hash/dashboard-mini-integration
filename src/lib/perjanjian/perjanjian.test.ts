import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { htmlPerjanjian, perluWali } from './template';
import { bacaIsian } from './isian';
import { nomorPerjanjian } from './nomor';

const BODY = {
  nama: 'Uji <b>', nik: '1'.repeat(16), alamat: 'Jl. Uji', telp: '0812', pekerjaan: 'Mahasiswi', instansi: 'Kampus Uji',
  kamar: '1', lantai: '1', tipe: 'Standar', mulai: '2027-01-05', durasi: '3', harga: '1.200.000', dp: '600000',
  nikPengelola: '2'.repeat(16), waliNama: 'Wali Uji', waliNik: '3'.repeat(16), waliAlamat: 'Jl. Wali', waliTelp: '0813'
};
const html = (tanggal: string) => htmlPerjanjian({ nomor: 'ADM/PSK/TD/001/2026', tanggal: '2026-12-25', ...bacaIsian(BODY, { tempat: 'Kota', tanggal }) });

test('batas umur wali tepat di ulang tahun ke-18', () => {
  assert.equal(perluWali('2009-01-05', '2027-01-05'), false);
  assert.equal(perluWali('2009-01-06', '2027-01-05'), true);
  assert.equal(perluWali('2008-02-29', '2026-02-28'), true);
  assert.equal(perluWali('2008-02-29', '2026-03-01'), false);
});

test('bagian wali hanya untuk di bawah 18', () => {
  const anak = html('2010-03-10');
  assert.match(anak, /PERSETUJUAN DAN TANGGUNG JAWAB/);
  assert.match(anak, /PASAL 10/);
  const dewasa = html('2000-03-10');
  assert.doesNotMatch(dewasa, /Wali/);
  assert.doesNotMatch(dewasa, /PASAL 10/);
});

test('isian di-escape, tanpa ibu kandung', () => {
  const h = html('2010-03-10');
  assert.ok(!h.includes('Uji <b>'));
  assert.doesNotMatch(h, /ibu kandung/i);
  assert.match(h, /Rp 1\.200\.000/);
});

test('listrik termasuk sewa hanya untuk Eco (Non AC)', () => {
  const listrik = (tipe: string) => bacaIsian({ ...BODY, tipe }, { tempat: '', tanggal: '2000-01-01' }).listrikDitanggung;
  assert.equal(listrik('Eco (Non AC)'), false);
  for (const t of ['Eco (AC)', 'Comfy (AC)', 'Classic (AC)']) assert.equal(listrik(t), true);
});

test('isian tidak lengkap ditolak', () => {
  assert.throws(() => bacaIsian(BODY, { tempat: '', tanggal: '' }), /Tanggal lahir/);
  assert.throws(() => bacaIsian({ ...BODY, nik: '12' }, { tempat: '', tanggal: '2000-01-01' }), /16 digit/);
  assert.throws(() => bacaIsian({ ...BODY, waliNama: '' }, { tempat: '', tanggal: '2010-01-01' }), /Nama wali/);
});

test('nomor urut per tahun dan tetap untuk booking yang sama', async () => {
  const db = createClient({ url: ':memory:' });
  await db.execute('CREATE TABLE app_config (key TEXT PRIMARY KEY, value TEXT)');
  assert.equal(await nomorPerjanjian(db, 'A', 2026), 'ADM/PSK/TD/001/2026');
  assert.equal(await nomorPerjanjian(db, 'B', 2026), 'ADM/PSK/TD/002/2026');
  assert.equal(await nomorPerjanjian(db, 'A', 2026), 'ADM/PSK/TD/001/2026');
  assert.equal(await nomorPerjanjian(db, 'A', 2027), 'ADM/PSK/TD/001/2027');
});
