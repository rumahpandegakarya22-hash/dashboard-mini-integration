import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { aturTipeKamar, buatTipe, hapusTipe, listTipe, ubahTarifTipe, ubahTipe } from './db';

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
  ukuran: '3 x 4 m',
  kasur: 'Kasur queen 160x200',
  spesifikasi: ['AC', 'Kamar mandi dalam'],
  catatan: null,
};

async function siapkan() {
  const db = createClient({ url: ':memory:' });
  await db.executeMultiple(fs.readFileSync('db/baseline.sql', 'utf8'));
  for (const f of ['006_kamar_harga_log.sql', '007_tipe_kamar.sql', '008_tipe_kamar_log.sql', '009_tipe_kamar_detail.sql']) {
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

test('detail tipe: simpan dan baca ulang, validasi ukuran/kasur', async () => {
  const db = await siapkan();
  const r = await buatTipe(db, { ...tarif, catatan: ' dekat tangga ' });
  assert.ok(r.ok);
  const [t] = await listTipe(db);
  assert.equal(t.ukuran, '3 x 4 m');
  assert.deepEqual(t.spesifikasi, ['AC', 'Kamar mandi dalam']);
  assert.equal(t.catatan, 'dekat tangga');

  assert.deepEqual(await buatTipe(db, { ...tarif, nama: 'X', kasur: '' }), { ok: false, error: 'Kasur wajib diisi.' });
  assert.deepEqual(await buatTipe(db, { ...tarif, nama: 'X', ukuran: ' ' }), { ok: false, error: 'Ukuran wajib diisi.' });
});

test('ubahTarifTipe: tipe lama tanpa detail tetap bisa ganti tarif, detail tidak berubah', async () => {
  const db = await siapkan();
  await db.execute({
    sql: 'INSERT INTO tipe_kamar (nama, harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun) VALUES (?, 1, 2, 3, 4, 5, 6)',
    args: ['Lama'],
  });
  const [lama] = await listTipe(db);
  const hasil = await ubahTarifTipe(db, lama.id, {
    harga_bulan: 900000, harga_2bulan: 1700000, harga_3bulan: 2500000, harga_6bulan: 4800000, harga_9bulan: 7000000, harga_tahun: 9000000,
  });
  assert.deepEqual(hasil, { ok: true, kamarTerdampak: 0 });
  const [baru] = await listTipe(db);
  assert.equal(baru.hargaBulan, 900000);
  assert.equal(baru.ukuran, '');
  assert.equal((await ubahTarifTipe(db, 9999, { harga_bulan: 1, harga_2bulan: 1, harga_3bulan: 1, harga_6bulan: 1, harga_9bulan: 1, harga_tahun: 1 })).ok, false);
});

test('aturTipeKamar: simpan massal, nama ikut tipe, semua-atau-tidak-sama-sekali', async () => {
  const db = await siapkan();
  const a = await buatTipe(db, tarif);
  const b = await buatTipe(db, { ...tarif, nama: 'Tipe B' });
  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) return;
  for (const no of [1, 2, 3]) await tambahKamar(db, no, null, null);

  const hasil = await aturTipeKamar(db, [
    { noKamar: 1, tipeId: a.id },
    { noKamar: 2, tipeId: b.id },
    { noKamar: 2, tipeId: a.id },
  ]);
  assert.ok(hasil.ok && hasil.jumlah === 2);
  const baca = async () => (await db.execute('SELECT no_kamar, tipe_id, tipe_kamar FROM kamar ORDER BY no_kamar')).rows.map((r) => [r.no_kamar, r.tipe_id, r.tipe_kamar]);
  assert.deepEqual(await baca(), [[1, a.id, 'Tipe A'], [2, a.id, 'Tipe A'], [3, null, null]]);

  assert.deepEqual(await aturTipeKamar(db, [{ noKamar: 1, tipeId: null }, { noKamar: 99, tipeId: a.id }]), { ok: false, error: 'Kamar 99 tidak ditemukan.' });
  assert.deepEqual(await aturTipeKamar(db, [{ noKamar: 3, tipeId: 999 }]), { ok: false, error: 'Tipe kamar tidak ditemukan.' });
  assert.deepEqual(await aturTipeKamar(db, []), { ok: false, error: 'Tidak ada perubahan.' });
  assert.deepEqual(await baca(), [[1, a.id, 'Tipe A'], [2, a.id, 'Tipe A'], [3, null, null]]);

  assert.ok((await aturTipeKamar(db, [{ noKamar: 1, tipeId: null }])).ok);
  assert.deepEqual((await baca())[0], [1, null, null]);
});
