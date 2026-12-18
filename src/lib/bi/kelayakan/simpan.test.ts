import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi } from '../db-uji';
import { daftarSkenario, hapusSkenario, ITERASI_MC, simpanSkenario } from './simpan';
import { hitungSemua } from './hitung';
import { TEMPLATE } from './template';
import { parseSpek } from './skema';
import type { SpekVariabel } from './monte-carlo';

const input = () => {
  const t = structuredClone(TEMPLATE.reposisi_kost);
  t.modal[0].nominal = 100_000_000;
  t.pendapatan[0].nilaiBulanan = 10_000_000;
  return t;
};
const spek: SpekVariabel[] = [{ variabel: 'pendapatanX', jenis: 'segitiga', min: 0.8, mode: 1, maks: 1.2 }];
const buat = (db: Awaited<ReturnType<typeof dbUjiBi>>, nama = 'S', locationKey: number | null = null) =>
  simpanSkenario(db, { nama, locationKey, input: input(), spekMc: spek, oleh: 'owner' });

test('simpanSkenario menghitung ulang di server: skenario_hasil sama dengan hitungSemua', async () => {
  const db = await dbUjiBi();
  const r = await buat(db);
  const tersimpan = JSON.parse(String((await db.execute({ sql: 'SELECT hasil FROM skenario_hasil WHERE skenario_id = ?', args: [r.id] })).rows[0].hasil));
  assert.deepEqual(tersimpan, JSON.parse(JSON.stringify(hitungSemua(input(), spek, { iterasi: ITERASI_MC, seed: r.id }))));
  assert.deepEqual(JSON.parse(JSON.stringify(r.hasil)), tersimpan);
});

test('update menaikkan versi dan menambah baris hasil', async () => {
  const db = await dbUjiBi();
  const a = await buat(db);
  const b = await simpanSkenario(db, { id: a.id, nama: 'S2', locationKey: null, input: input(), spekMc: spek, oleh: 'owner' });
  assert.deepEqual([a.versi, b.versi, b.id], [1, 2, a.id]);
  assert.equal(Number((await db.execute({ sql: 'SELECT COUNT(*) n FROM skenario_hasil WHERE skenario_id = ?', args: [a.id] })).rows[0].n), 2);
});

test('update skenario yang tidak ada ditolak', async () => {
  await assert.rejects(simpanSkenario(await dbUjiBi(), { id: 999, nama: 'x', locationKey: null, input: input(), spekMc: [], oleh: 'o' }), /tidak ditemukan/);
});

test('hapus lunak menyembunyikan dari daftar', async () => {
  const db = await dbUjiBi();
  const a = await buat(db);
  await hapusSkenario(db, a.id, 'owner');
  assert.deepEqual(await daftarSkenario(db, null), []);
});

test('daftarSkenario(1) memuat berlokasi A dan tanpa lokasi, tidak memuat berlokasi B; null memuat semua', async () => {
  const db = await dbUjiBi();
  await buat(db, 'tanpa', null); await buat(db, 'A', 1); await buat(db, 'B', 2);
  assert.deepEqual((await daftarSkenario(db, 1)).map((x) => x.nama).sort(), ['A', 'tanpa']);
  assert.deepEqual((await daftarSkenario(db, 2)).map((x) => x.nama).sort(), ['B', 'tanpa']);
  assert.equal((await daftarSkenario(db, null)).length, 3);
  assert.ok((await daftarSkenario(db, 1)).every((x) => x.hasil !== null));
});

test('skenario ke-101 ditolak', async () => {
  const db = await dbUjiBi();
  for (let i = 0; i < 100; i++) {
    await db.execute({ sql: "INSERT INTO skenario (template, nama, input, dibuat_oleh, diubah_oleh) VALUES ('kelayakan', ?, '{}', 'o', 'o')", args: [`s${i}`] });
  }
  await assert.rejects(buat(db), /Maksimal 100/);
});

test('label baris skenario selalu scenario', async () => {
  const db = await dbUjiBi();
  await buat(db);
  assert.deepEqual((await db.execute('SELECT DISTINCT label FROM skenario')).rows.map((x) => x.label), ['scenario']);
});

test('parseSpek menolak urutan min/mode/maks salah dan jumlah berlebih', () => {
  assert.equal(parseSpek(spek).ok, true);
  assert.equal(parseSpek([{ ...spek[0], min: 2 }]).ok, false);
  assert.equal(parseSpek(Array(5).fill(spek[0])).ok, false);
});

test('parseSpek menolak faktor di luar 0–5 tetapi geser mulai boleh negatif', () => {
  const m = { variabel: 'modalX', jenis: 'seragam', min: -5, mode: -5, maks: -5 };
  assert.equal(parseSpek([m]).ok, false);
  assert.equal(parseSpek([{ ...m, maks: 9, mode: 1, min: 1 }]).ok, false);
  assert.equal(parseSpek([{ variabel: 'geserMulaiBulan', jenis: 'seragam', min: -3, mode: 0, maks: 3 }]).ok, true);
});

test('update tanpa locationKey mempertahankan lokasi skenario', async () => {
  const db = await dbUjiBi();
  const a = await buat(db, 'B', 2);
  await simpanSkenario(db, { id: a.id, nama: 'B2', input: input(), spekMc: spek, oleh: 'owner' });
  assert.equal((await daftarSkenario(db, 2)).find((s) => s.id === a.id)?.locationKey, 2);
});
