import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient, type Client } from '@libsql/client';
import { daftarMasukanAnonim, tanggapiMasukanAnonim, komplainAnonimUntukLaporan, hitungKomplainAnonimTerbuka } from './masukan-anonim-db';

// Salinan db/migrations/013_masukan_anonim.sql (repo teman-rara).
const DDL = `CREATE TABLE tr_masukan_anonim (
  id               TEXT PRIMARY KEY,
  kode_samaran     TEXT NOT NULL,
  jenis            TEXT NOT NULL CHECK (jenis IN ('Komplain','Saran','Kritik')),
  category         TEXT NOT NULL CHECK (category IN ('Internet', 'Listrik', 'Air', 'AC', 'kebersihan', 'Keamanan', 'Fasilitas', 'Pelayanan', 'Lainnya')),
  kelompok         TEXT,
  subkategori      TEXT NOT NULL,
  kategori_lainnya TEXT,
  judul            TEXT NOT NULL,
  isi              TEXT NOT NULL,
  periode          TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'Menunggu',
  response_note    TEXT,
  responded_by     TEXT,
  responded_at     TEXT
) WITHOUT ROWID`;

async function dbUji(): Promise<Client> {
  const db = createClient({ url: ':memory:' });
  await db.execute(DDL);
  const ins = (id: string, jenis: string, periode: string, status: string) =>
    db.execute({
      sql: `INSERT INTO tr_masukan_anonim (id, kode_samaran, jenis, category, kelompok, subkategori, judul, isi, periode, status)
            VALUES (?, 'RAHASIA-KODE', ?, 'Listrik', 'Fasilitas Kamar', 'Listrik', ?, ?, ?, ?)`,
      args: [id, jenis, `Judul ${id}`, `Isi ${id}`, periode, status]
    });
  await ins('a', 'Komplain', '2026-06', 'Menunggu');
  await ins('b', 'Saran', '2026-06', 'Diproses');
  await ins('c', 'Komplain', '2026-06', 'Selesai');
  await ins('d', 'Komplain', '2026-05', 'Dibatalkan');
  await ins('e', 'Kritik', '2026-07', 'Menunggu');
  return db;
}
const baris = async (db: Client, id: string) =>
  (await db.execute({ sql: 'SELECT status, response_note, responded_by, responded_at FROM tr_masukan_anonim WHERE id = ?', args: [id] })).rows[0];

test('daftar: default hanya status terbuka, semua=true menampilkan semuanya, terbaru dulu', async () => {
  const db = await dbUji();
  assert.deepEqual((await daftarMasukanAnonim(db, false)).map((m) => m.id), ['e', 'b', 'a']);
  assert.deepEqual((await daftarMasukanAnonim(db, true)).map((m) => m.id), ['e', 'c', 'b', 'a', 'd']);
});

test('daftar: bentuk hasil tanpa kode_samaran', async () => {
  const db = await dbUji();
  const hasil = await daftarMasukanAnonim(db, true);
  assert.ok(!JSON.stringify(hasil).includes('RAHASIA-KODE'));
  assert.deepEqual(hasil.find((m) => m.id === 'a'), {
    id: 'a', tipe: 'Komplain', kategori: 'Fasilitas Kamar · Listrik', judul: 'Judul a', isi: 'Isi a',
    status: 'Menunggu', dilaporkan: '2026-06', tanggapan: '', ditanggapiOleh: null, ditanggapiPada: null
  });
});

test('tanggapi: mengisi status, tanggapan, penanggap, dan waktu; id tak ada → false', async () => {
  const db = await dbUji();
  assert.equal(await tanggapiMasukanAnonim(db, { id: 'a', status: 'Selesai', tanggapan: 'Sudah diperbaiki', oleh: 'dewi' }), true);
  const r = await baris(db, 'a');
  assert.deepEqual([r.status, r.response_note, r.responded_by], ['Selesai', 'Sudah diperbaiki', 'dewi']);
  assert.match(String(r.responded_at), /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(await tanggapiMasukanAnonim(db, { id: 'tak-ada', status: 'Diproses', tanggapan: '', oleh: 'dewi' }), false);
});

test('tanggapi: tanpa tanggapan, penanggap dan waktu kosong', async () => {
  const db = await dbUji();
  await tanggapiMasukanAnonim(db, { id: 'a', status: 'Diproses', tanggapan: '', oleh: 'dewi' });
  const r = await baris(db, 'a');
  assert.deepEqual([r.status, r.response_note, r.responded_by, r.responded_at], ['Diproses', null, null, null]);
});

test('tanggapi: baris Dibatalkan tidak berubah', async () => {
  const db = await dbUji();
  assert.equal(await tanggapiMasukanAnonim(db, { id: 'd', status: 'Diproses', tanggapan: 'Telat', oleh: 'dewi' }), false);
  const r = await baris(db, 'd');
  assert.deepEqual([r.status, r.response_note, r.responded_by], ['Dibatalkan', null, null]);
});

test('laporan: hanya Komplain dalam rentang bulan, kamar -, tanpaTanggal', async () => {
  const db = await dbUji();
  const r = await komplainAnonimUntukLaporan(db, { dari: '2026-06-01', sampai: '2026-06-30' });
  assert.deepEqual(r, [
    { tanggal: '2026-06', kamar: '-', kategori: 'Fasilitas Kamar · Listrik', kategoriLengkap: 'Fasilitas Kamar · Listrik', deskripsi: 'Isi a', status: 'Menunggu', tanpaTanggal: true },
    { tanggal: '2026-06', kamar: '-', kategori: 'Fasilitas Kamar · Listrik', kategoriLengkap: 'Fasilitas Kamar · Listrik', deskripsi: 'Isi c', status: 'Selesai', tanpaTanggal: true }
  ]);
});

test('hitung: hanya Komplain terbuka', async () => {
  assert.equal(await hitungKomplainAnonimTerbuka(await dbUji()), 1);
});

test('tabel belum ada: laporan kosong dan hitungan 0', async () => {
  const db = createClient({ url: ':memory:' });
  assert.deepEqual(await komplainAnonimUntukLaporan(db, { dari: '2026-06-01', sampai: '2026-06-30' }), []);
  assert.equal(await hitungKomplainAnonimTerbuka(db), 0);
});

test('laporan: error selain tabel belum ada tidak ditelan', async () => {
  const db = createClient({ url: ':memory:' });
  await db.execute('CREATE TABLE tr_masukan_anonim (id TEXT)');
  await assert.rejects(() => komplainAnonimUntukLaporan(db, { dari: '2026-06-01', sampai: '2026-06-30' }), /no such column/);
});
