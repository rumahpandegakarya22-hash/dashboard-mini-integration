import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { buatTipe, hapusTipe, listTipe, ubahTipe } from './db';

const tarif = {
  nama: 'Tipe A',
  hargaBulan: 1000000,
  harga2bulan: 1900000,
  harga3bulan: 2800000,
  harga6bulan: 5500000,
  harga9bulan: 8000000,
  hargaTahun: 10000000,
  luasM2: 12,
  fasilitas: 'AC',
};

async function siapkan() {
  const db = createClient({ url: ':memory:' });
  await db.executeMultiple(fs.readFileSync('db/baseline.sql', 'utf8'));
  for (const f of ['006_kamar_harga_log.sql', '007_tipe_kamar.sql', '008_tipe_kamar_log.sql']) {
    await db.executeMultiple(fs.readFileSync(`db/migrasi/${f}`, 'utf8'));
  }
  return db;
}

async function tambahKamar(db: ReturnType<typeof createClient>, no: number, tipeId: number | null, nama: string | null) {
  await db.execute({
    sql: 'INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, tipe_id, harga_bulan) VALUES (?, ?, ?, ?, ?)',
    args: [`K${no}`, no, nama, tipeId, 1000000],
  });
}

test('ubah nama tipe ikut mengubah kamar.tipe_kamar', async () => {
  const db = await siapkan();
  const r = await buatTipe(db, tarif);
  assert.ok(r.ok);
  if (!r.ok) return;
  await tambahKamar(db, 1, r.id, 'Tipe A');
  await tambahKamar(db, 2, r.id, 'Tipe A');
  await tambahKamar(db, 3, null, 'Tipe A');
  const u = await ubahTipe(db, r.id, { ...tarif, nama: ' Tipe  Baru ' });
  assert.deepEqual(u, { ok: true, kamarTerdampak: 2 });
  const rows = (await db.execute('SELECT no_kamar, tipe_kamar FROM kamar ORDER BY no_kamar')).rows;
  assert.deepEqual(rows.map((x) => x.tipe_kamar), ['Tipe Baru', 'Tipe Baru', 'Tipe A']);
});

test('hapus tipe yang masih dipakai ditolak dengan pesan jelas', async () => {
  const db = await siapkan();
  const r = await buatTipe(db, tarif);
  if (!r.ok) throw new Error('buat gagal');
  await tambahKamar(db, 1, r.id, 'Tipe A');
  await tambahKamar(db, 2, r.id, 'Tipe A');
  assert.deepEqual(await hapusTipe(db, r.id), { ok: false, error: 'Tipe masih dipakai oleh 2 kamar.' });
  assert.equal((await listTipe(db)).length, 1);
});

test('hapus tipe kosong berhasil', async () => {
  const db = await siapkan();
  const r = await buatTipe(db, tarif);
  if (!r.ok) throw new Error('buat gagal');
  assert.deepEqual(await hapusTipe(db, r.id), { ok: true });
  assert.equal((await listTipe(db)).length, 0);
});

test('nama ganda (setelah normalisasi) ditolak', async () => {
  const db = await siapkan();
  assert.ok((await buatTipe(db, tarif)).ok);
  assert.deepEqual(await buatTipe(db, { ...tarif, nama: 'Tipe  A ' }), { ok: false, error: 'Nama tipe sudah dipakai.' });
  assert.deepEqual(await buatTipe(db, { ...tarif, nama: 'tipe a' }), { ok: false, error: 'Nama tipe sudah dipakai.' });
  const b = await buatTipe(db, { ...tarif, nama: 'Tipe B' });
  if (!b.ok) throw new Error('buat gagal');
  assert.deepEqual(await ubahTipe(db, b.id, { ...tarif, nama: 'TIPE A' }), { ok: false, error: 'Nama tipe sudah dipakai.' });
});

test('listTipe menghitung jumlah kamar per tipe', async () => {
  const db = await siapkan();
  const a = await buatTipe(db, tarif);
  const b = await buatTipe(db, { ...tarif, nama: 'Tipe B' });
  await buatTipe(db, { ...tarif, nama: 'Tipe C', luasM2: null, fasilitas: null });
  if (!a.ok || !b.ok) throw new Error('buat gagal');
  await tambahKamar(db, 1, a.id, 'Tipe A');
  await tambahKamar(db, 2, a.id, 'Tipe A');
  await tambahKamar(db, 3, b.id, 'Tipe B');
  await tambahKamar(db, 4, null, null);
  const l = await listTipe(db);
  assert.deepEqual(l.map((t) => [t.nama, t.jumlahKamar]), [['Tipe A', 2], ['Tipe B', 1], ['Tipe C', 0]]);
  assert.equal(l[0].hargaBulan, 1000000);
  assert.equal(l[2].luasM2, null);
});

test('input tarif tidak valid ditolak', async () => {
  const db = await siapkan();
  const r = await buatTipe(db, { ...tarif, hargaBulan: 0 });
  assert.equal(r.ok, false);
  assert.equal((await buatTipe(db, { ...tarif, nama: '   ' })).ok, false);
});

test('ubah tanpa ganti nama berhasil dan tidak menyentuh kamar', async () => {
  const db = await siapkan();
  const r = await buatTipe(db, tarif);
  if (!r.ok) throw new Error('buat gagal');
  await tambahKamar(db, 1, r.id, 'Tipe A');
  const u = await ubahTipe(db, r.id, { ...tarif, hargaBulan: 1100000 });
  assert.deepEqual(u, { ok: true, kamarTerdampak: 1 });
  assert.equal((await listTipe(db))[0].hargaBulan, 1100000);
  assert.equal((await db.execute('SELECT tipe_kamar FROM kamar')).rows[0].tipe_kamar, 'Tipe A');
});

test('ubah id yang tidak ada ditolak', async () => {
  const db = await siapkan();
  assert.deepEqual(await ubahTipe(db, 999, tarif), { ok: false, error: 'Tipe tidak ditemukan.' });
});

test('nama lama basi (rename bersamaan) tetap menyelaraskan kamar', async () => {
  const db = await siapkan();
  const r = await buatTipe(db, tarif);
  if (!r.ok) throw new Error('buat gagal');
  await tambahKamar(db, 1, r.id, 'Tipe A');
  // Request A mengganti nama ke Y tepat setelah request B membaca nama lama.
  const asli = db.execute.bind(db);
  let sudah = false;
  db.execute = (async (stmt: Parameters<typeof asli>[0]) => {
    const hasil = await asli(stmt);
    if (!sudah && /SELECT nama FROM tipe_kamar/.test(String(typeof stmt === 'string' ? stmt : (stmt as { sql: string }).sql))) {
      sudah = true;
      await ubahTipe(db, r.id, { ...tarif, nama: 'Tipe Y' });
    }
    return hasil;
  }) as typeof db.execute;
  const u = await ubahTipe(db, r.id, tarif); // B kirim nama X
  db.execute = asli;
  assert.ok(u.ok);
  const t = (await db.execute('SELECT nama FROM tipe_kamar')).rows[0].nama;
  const k = (await db.execute('SELECT tipe_kamar FROM kamar')).rows[0].tipe_kamar;
  assert.equal(k, t);
});
