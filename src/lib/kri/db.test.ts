import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { aturFasilitas, bacaAturan, bacaFasilitas, bacaKri, fasilitasKri, GalatKri, simpanAturan, tambahFasilitas } from './db';
import { dbUjiKri, pastikanFasilitas, tambahTiket } from './db-uji';
import type { AturanKriInput } from './skema';

const HARI = '2026-12-09';
const input = (o: Partial<AturanKriInput> = {}): AturanKriInput => ({
  nama: 'Servis AC', fasilitas: 'AC', jenisPerawatan: null, intervalHari: 90, akanDatangHari: 14, tanggalAwal: '2026-01-01', aktif: true, ...o,
});
const satu = async (db: Client, o: Partial<AturanKriInput> = {}) => {
  await simpanAturan(db, input(o), 'owner');
  return (await bacaKri(db, HARI))[0];
};

test('tiket Selesai yang cocok menjadi terakhir dilakukan', async () => {
  const db = await dbUjiKri();
  await tambahTiket(db, { fasilitas: 'AC', selesai: '2026-11-01' });
  await simpanAturan(db, input(), 'owner');
  assert.equal((await bacaKri(db, HARI))[0].terakhir, '2026-11-01');
});

test('tiket Selesai bertanggal masa depan tidak menutup KRI', async () => {
  const db = await dbUjiKri();
  await tambahTiket(db, { fasilitas: 'AC', selesai: '2026-12-20' });
  const h = await satu(db, { tanggalAwal: '2026-09-01' });
  assert.equal(h.terakhir, '2026-09-01');
  assert.equal(h.status, 'lewat');
});

test('status selain Selesai dan Selesai tanpa tanggal diabaikan', async () => {
  const db = await dbUjiKri();
  await tambahTiket(db, { fasilitas: 'AC', status: 'Proses', selesai: '2026-12-01' });
  await tambahTiket(db, { fasilitas: 'AC', status: 'Tertunda', selesai: '2026-12-01' });
  await tambahTiket(db, { fasilitas: 'AC', status: 'Selesai', selesai: null });
  assert.equal((await satu(db, { tanggalAwal: '2026-09-01' })).terakhir, '2026-09-01');
});

test('nama fasilitas tidak membedakan huruf besar dan spasi ujung', async () => {
  const db = await dbUjiKri();
  await tambahTiket(db, { fasilitas: ' ac ', selesai: '2026-11-15' });
  assert.equal((await satu(db)).terakhir, '2026-11-15');
});

test('jenis perawatan: aturan berjenis hanya cocok jenis itu, tanpa jenis cocok semua', async () => {
  const db = await dbUjiKri();
  await tambahTiket(db, { fasilitas: 'AC', jenis: 'Penggantian Komponen', selesai: '2026-11-20' });
  await simpanAturan(db, input({ nama: 'Servis AC', jenisPerawatan: 'Pembersihan Berkala' }), 'owner');
  await simpanAturan(db, input({ nama: 'Apa pun AC', jenisPerawatan: null }), 'owner');
  const per = Object.fromEntries((await bacaKri(db, HARI)).map((h) => [h.aturan.nama, h.terakhir]));
  assert.equal(per['Servis AC'], '2026-01-01');
  assert.equal(per['Apa pun AC'], '2026-11-20');
});

test('dua aturan berfasilitas sama dinilai sendiri-sendiri', async () => {
  const db = await dbUjiKri();
  await simpanAturan(db, input({ nama: 'AC 90 hari', intervalHari: 90 }), 'owner');
  await simpanAturan(db, input({ nama: 'AC 365 hari', intervalHari: 365 }), 'owner');
  const per = Object.fromEntries((await bacaKri(db, HARI)).map((h) => [h.aturan.nama, h.status]));
  assert.equal(per['AC 90 hari'], 'lewat');
  assert.equal(per['AC 365 hari'], 'aman');
});

test('aturan nonaktif tidak muncul di bacaKri, tetap di bacaAturan; daftar fasilitas tidak tergantung aturan', async () => {
  const db = await dbUjiKri();
  await simpanAturan(db, input({ aktif: false }), 'owner');
  await simpanAturan(db, input({ nama: 'Listrik', fasilitas: 'Kelistrikan' }), 'owner');
  assert.deepEqual((await bacaKri(db, HARI)).map((h) => h.aturan.nama), ['Listrik']);
  assert.deepEqual(await fasilitasKri(db), ['AC', 'Kelistrikan']);
  assert.equal((await bacaAturan(db)).length, 2);
});

test('ubah aturan memakai id; nama ganda (beda huruf besar) ditolak', async () => {
  const db = await dbUjiKri();
  const id = await simpanAturan(db, input(), 'owner');
  await simpanAturan(db, input({ id, intervalHari: 30 }), 'owner');
  assert.equal((await bacaAturan(db))[0].intervalHari, 30);
  await assert.rejects(simpanAturan(db, input({ nama: 'SERVIS ac' }), 'owner'), GalatKri);
});

test('mengubah id yang tidak ada ditolak', async () => {
  const db = await dbUjiKri();
  await assert.rejects(simpanAturan(db, input({ id: 999 }), 'owner'), GalatKri);
});

test('fasilitas: tambah di-trim, daftar aktif urut abjad, nama ganda (beda huruf) ditolak', async () => {
  const db = await dbUjiKri();
  await tambahFasilitas(db, '  Pompa Air ', 'owner');
  assert.deepEqual(await fasilitasKri(db), ['AC', 'Kelistrikan', 'Pompa Air']);
  await assert.rejects(tambahFasilitas(db, 'pompa AIR', 'owner'), GalatKri);
  await assert.rejects(tambahFasilitas(db, '   ', 'owner'), GalatKri);
});

test('aturan hanya boleh memakai fasilitas yang ada di daftar; nama disamakan dengan daftar', async () => {
  const db = await dbUjiKri();
  await assert.rejects(simpanAturan(db, input({ fasilitas: 'Genset' }), 'owner'), /Genset/);
  await simpanAturan(db, input({ fasilitas: 'ac' }), 'owner');
  assert.equal((await bacaAturan(db))[0].fasilitas, 'AC');
});

test('fasilitas nonaktif: tidak di pilihan, tidak bisa dipakai aturan baru, tetap di bacaFasilitas', async () => {
  const db = await dbUjiKri();
  const id = await tambahFasilitas(db, 'Genset', 'owner');
  await aturFasilitas(db, id, false);
  assert.deepEqual(await fasilitasKri(db), ['AC', 'Kelistrikan']);
  assert.equal((await bacaFasilitas(db)).find((f) => f.nama === 'Genset')?.aktif, false);
  await assert.rejects(simpanAturan(db, input({ fasilitas: 'Genset' }), 'owner'), GalatKri);
  await assert.rejects(tambahFasilitas(db, 'Genset', 'owner'), /nonaktif/);
});

test('fasilitas yang dipakai aturan aktif tidak bisa dinonaktifkan sampai aturannya nonaktif', async () => {
  const db = await dbUjiKri();
  const idAc = (await bacaFasilitas(db)).find((f) => f.nama === 'AC')!.id;
  const idAturan = await simpanAturan(db, input(), 'owner');
  await assert.rejects(aturFasilitas(db, idAc, false), /Servis AC/);
  await simpanAturan(db, input({ id: idAturan, aktif: false }), 'owner');
  await aturFasilitas(db, idAc, false);
  assert.deepEqual(await fasilitasKri(db), ['Kelistrikan']);
});

test('aturFasilitas dengan id yang tidak ada ditolak', async () => {
  const db = await dbUjiKri();
  await assert.rejects(aturFasilitas(db, 999, false), GalatKri);
});
