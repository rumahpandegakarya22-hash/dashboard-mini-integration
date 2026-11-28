import test from 'node:test';
import assert from 'node:assert/strict';
import { AturanSkema, ParameterSkema, TingkatSkema, type Parameter } from './skema';
import { bacaAturan, hapusTingkat, simpanAturan, simpanParameter, simpanTingkat, GalatAturan } from './db';
import { dbUji } from './db-uji';

const parameter: Parameter = {
  masaHangusHari: 90, hariBersih: 30, poinTurun: 1, jendelaEskalasiHari: 7, poinEskalasi: 1,
  jamPemberitahuan: 24, jamKeberatan: 48, jamKeputusan: 48, hariBayarDenda: 7, berlakuSejak: '',
};
const aturan = {
  kode: 'R7', nama: 'Parkir menutup jalan', kelompok: 'ringan' as const, poin: 1, bukti: 'Foto',
  dendaSatuan: 0, satuan: null, suratLangsung: null, batasUlang: null, aktif: true,
};
const sah = (s: { safeParse(v: unknown): { success: boolean } }, v: unknown) => s.safeParse(v).success;

test('angka umum: batas ditegakkan', () => {
  assert.ok(sah(ParameterSkema, parameter));
  assert.ok(!sah(ParameterSkema, { ...parameter, masaHangusHari: 0 }));
  assert.ok(!sah(ParameterSkema, { ...parameter, hariBersih: -1 }));
  assert.ok(sah(ParameterSkema, { ...parameter, hariBersih: 0 }));
  assert.ok(!sah(ParameterSkema, { ...parameter, jamKeberatan: 0 }));
  assert.ok(!sah(ParameterSkema, { ...parameter, masaHangusHari: 1.5 }));
  assert.ok(!sah(ParameterSkema, { ...parameter, berlakuSejak: '2026-02-30' }));
  assert.ok(sah(ParameterSkema, { ...parameter, berlakuSejak: '2026-02-28' }));
});

test('aturan dan tingkat: kode, poin, dan nominal diperiksa', () => {
  assert.ok(sah(AturanSkema, aturan));
  assert.ok(!sah(AturanSkema, { ...aturan, kode: 'x1' }));
  assert.ok(!sah(AturanSkema, { ...aturan, poin: -1 }));
  assert.ok(!sah(AturanSkema, { ...aturan, nama: 'ab' }));
  assert.ok(!sah(AturanSkema, { ...aturan, batasUlang: 0 }));
  assert.ok(!sah(AturanSkema, { ...aturan, dendaSatuan: 100, satuan: null }), 'denda per satuan butuh nama satuan');
  const tingkat = { ambang: 4, nama: 'SP II', denda: 100000, tindakan: '', pesan: '', akhiriSewa: false };
  assert.ok(sah(TingkatSkema, tingkat));
  assert.ok(!sah(TingkatSkema, { ...tingkat, ambang: 0 }));
  assert.ok(!sah(TingkatSkema, { ...tingkat, denda: -1 }));
});

test('bacaAturan: isi awal terbaca dengan angka umum', async () => {
  const r = await bacaAturan(await dbUji());
  assert.equal(r.aturan.length, 21);
  assert.equal(r.tangga.length, 6);
  assert.deepEqual(r.parameter, parameter);
  assert.deepEqual(r.aturan.slice(0, 2).map((a) => a.kode), ['R1', 'R2']);
  assert.equal(r.aturan.at(-1)!.kode, 'B10', 'urut kelompok lalu nomor kode');
});

test('simpan: ambang yang sudah ada diperbarui, aturan baru ditambah lalu bisa diubah', async () => {
  const db = await dbUji();
  await simpanTingkat({ ambang: 4, nama: 'SP II', denda: 150000, tindakan: '', pesan: '', akhiriSewa: false }, db);
  await simpanAturan(aturan, db);
  await simpanAturan({ ...aturan, poin: 2, aktif: false }, db);
  await simpanParameter({ ...parameter, masaHangusHari: 120 }, 'owner', db);
  const r = await bacaAturan(db);
  assert.equal(r.tangga.length, 6);
  assert.equal(r.tangga.find((t) => t.ambang === 4)!.denda, 150000);
  assert.equal(r.aturan.length, 22);
  assert.deepEqual([r.aturan.find((a) => a.kode === 'R7')!.poin, r.aturan.find((a) => a.kode === 'R7')!.aktif], [2, false]);
  assert.equal(r.parameter.masaHangusHari, 120);
});

test('surat langsung harus menunjuk tingkat yang ada, dan tingkat yang dipakai tidak bisa dihapus', async () => {
  const db = await dbUji();
  await assert.rejects(simpanAturan({ ...aturan, suratLangsung: 9 }, db), GalatAturan);
  await assert.rejects(hapusTingkat(3, db), /dipakai/);
  await hapusTingkat(1, db);
  await assert.rejects(hapusTingkat(1, db), /tidak ditemukan/);
  assert.equal((await bacaAturan(db)).tangga.length, 5);
});

test('tambah aturan baru dengan kode yang sudah ada ditolak, isi lama tidak tertimpa', async () => {
  const db = await dbUji();
  await assert.rejects(simpanAturan({ ...aturan, kode: 'R1' }, db, true), /sudah ada/);
  assert.equal((await bacaAturan(db)).aturan[0].nama, 'Alat makan/masak tidak dicuci setelah dipakai');
});

test('tambah tingkat baru dengan ambang yang sudah ada ditolak, denda lama tidak tertimpa', async () => {
  const db = await dbUji();
  const isi = { ambang: 4, nama: 'Lain', denda: 0, tindakan: '', pesan: '', akhiriSewa: false };
  await assert.rejects(simpanTingkat(isi, db, true), /sudah ada/);
  assert.equal((await bacaAturan(db)).tangga.find((t) => t.ambang === 4)!.denda, 100000);
});
