import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUji } from './db-uji';
import { hapusAkun, listAkun, tambahAkun, ubahAkun } from './akun';
import { AkuntansiError, catatTransaksi } from './posting';

const invalid = (pola: RegExp) => (e: unknown) => e instanceof AkuntansiError && e.kode === 'INVALID' && pola.test(e.message);
const beban = { nama: 'Beban Uji', kelompok: 'Beban', arusKas: 'Operasi', kasBank: false } as const;
const meta = (id: string) => ({ id, tanggal: '2026-12-14', keterangan: 'uji', lampiranId: 'f', oleh: 'u', hariIni: '2026-12-14' });
const catat = (db: Awaited<ReturnType<typeof dbUji>>, akun: number, id: string) =>
  catatTransaksi(db, { jenis: 'beban', akun, sumber: 'belum_dibayar', nominal: 1 }, meta(id));
const satu = async (db: Awaited<ReturnType<typeof dbUji>>, kode: number) => (await listAkun(db)).find((a) => a.kode === kode);

test('akun beban baru mendapat kode 5015', async () => {
  const db = await dbUji();
  assert.equal(await tambahAkun(db, beban), 5015);
});

test('akun kas baru mendapat kode 1007', async () => {
  const db = await dbUji();
  assert.equal(await tambahAkun(db, { nama: 'Bank Baru', kelompok: 'Aset', arusKas: 'Operasi', kasBank: true }), 1007);
});

test('nama ganda ditolak walau beda huruf besar', async () => {
  const db = await dbUji();
  await assert.rejects(tambahAkun(db, { ...beban, nama: 'beban listrik' }), invalid(/sudah ada/));
});

test('akun sistem tidak bisa dihapus atau dinonaktifkan', async () => {
  const db = await dbUji();
  await assert.rejects(hapusAkun(db, 2004), invalid(/terpakai/));
  await assert.rejects(ubahAkun(db, 2004, { aktif: false }), invalid(/sistem/));
  await ubahAkun(db, 2004, { nama: 'Sewa di Muka' });
  assert.equal((await satu(db, 2004))?.nama, 'Sewa di Muka');
});

test('akun berjurnal hanya bisa diganti nama atau dinonaktifkan', async () => {
  const db = await dbUji();
  await catat(db, 5001, 'a');
  assert.equal((await satu(db, 5001))?.terpakai, true);
  await assert.rejects(hapusAkun(db, 5001), invalid(/terpakai/));
  await assert.rejects(ubahAkun(db, 5001, { kelompok: 'Aset' }), invalid(/tidak bisa diubah/));
  await ubahAkun(db, 5001, { aktif: false });
  await assert.rejects(catat(db, 5001, 'b'), invalid(/tidak tersedia/));
});

test('akun kosong bisa dihapus', async () => {
  const db = await dbUji();
  const kode = await tambahAkun(db, beban);
  await hapusAkun(db, kode);
  assert.equal(await satu(db, kode), undefined);
});
