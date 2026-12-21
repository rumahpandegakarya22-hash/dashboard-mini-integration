import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@libsql/client';

type Kamar = [no: number, tipe: string | null, harga: number | null];

async function siapkan(rows: Kamar[]) {
  const db = createClient({ url: ':memory:' });
  await db.executeMultiple(fs.readFileSync('db/baseline.sql', 'utf8'));
  for (const [no, tipe, harga] of rows) {
    await db.execute({
      sql: 'INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan) VALUES (?, ?, ?, ?)',
      args: [`K${no}`, no, tipe, harga],
    });
  }
  return db;
}

const jalankan = (db: ReturnType<typeof createClient>) =>
  db.executeMultiple(fs.readFileSync('db/migrasi/007_tipe_kamar.sql', 'utf8'));

test('isi tipe dari kamar: satu baris per tipe, nama dirapikan', async () => {
  const db = await siapkan([[1, 'Tipe A ', 1000000], [2, 'Tipe A', 1000000], [3, 'Tipe B', 1500000]]);
  await jalankan(db);
  const tipe = (await db.execute('SELECT nama, harga_bulan FROM tipe_kamar ORDER BY nama')).rows;
  assert.deepEqual(tipe.map((r) => [r.nama, r.harga_bulan]), [['Tipe A', 1000000], ['Tipe B', 1500000]]);
  const k = (await db.execute('SELECT tipe_id FROM kamar WHERE no_kamar IN (1,2)')).rows;
  assert.equal(k.length, 2);
  assert.ok(k.every((r) => r.tipe_id !== null));
  assert.equal(k[0].tipe_id, k[1].tipe_id);
});

test('kamar tanpa tipe tetap NULL tipe_id', async () => {
  const db = await siapkan([[1, null, 1000000], [2, '', 1000000], [3, '   ', 1000000]]);
  await jalankan(db);
  assert.equal(Number((await db.execute('SELECT count(*) c FROM tipe_kamar')).rows[0].c), 0);
  assert.equal(Number((await db.execute('SELECT count(*) c FROM kamar WHERE tipe_id IS NULL')).rows[0].c), 3);
});

test('tipe dengan harga beda antar kamar: migrasi gagal dengan pesan jelas', async () => {
  const db = await siapkan([[1, 'Tipe Z', 1000000], [2, 'Tipe Z', 1200000]]);
  await assert.rejects(jalankan(db), /Tipe Z/);
  const kolom = (await db.execute("SELECT name FROM pragma_table_info('kamar')")).rows.map((r) => r.name);
  assert.equal(kolom.includes('tipe_id'), false);
});

test('jumlah kamar per tipe sama sebelum dan sesudah', async () => {
  const db = await siapkan([[1, 'Tipe A ', 1], [2, 'tipe a', 1], [3, 'Tipe B', 2], [4, null, 3]]);
  const sebelum = (await db.execute('SELECT count(*) c FROM kamar')).rows[0].c;
  await jalankan(db);
  const sesudah = (await db.execute('SELECT count(*) c FROM kamar')).rows[0].c;
  assert.equal(sesudah, sebelum);
  const per = (await db.execute('SELECT t.nama, count(*) c FROM kamar k JOIN tipe_kamar t ON t.id = k.tipe_id GROUP BY t.id ORDER BY t.nama')).rows;
  assert.deepEqual(per.map((r) => [r.nama, Number(r.c)]), [['Tipe A', 2], ['Tipe B', 1]]);
});

test('nama beda huruf besar/kecil digabung, harga diambil dari kamar bernomor terkecil', async () => {
  const db = await siapkan([[5, 'tipe a', 7], [2, 'Tipe A ', 7]]);
  await jalankan(db);
  const t = (await db.execute('SELECT nama FROM tipe_kamar')).rows;
  assert.deepEqual(t.map((r) => r.nama), ['Tipe A']);
});

const sql = (f: string) => fs.readFileSync(`db/migrasi/${f}`, 'utf8');

async function siapkanLog() {
  const db = await siapkan([[1, 'Tipe A', 1000000], [2, 'Tipe A', 1000000]]);
  await db.executeMultiple(sql('006_kamar_harga_log.sql'));
  await db.executeMultiple(sql('007_tipe_kamar.sql'));
  return db;
}
const hitungLog = async (db: ReturnType<typeof createClient>) =>
  Number((await db.execute('SELECT count(*) c FROM kamar_harga_log')).rows[0].c);

test('ubah harga tipe menulis enam baris log dengan tipe_id', async () => {
  const db = await siapkanLog();
  await db.executeMultiple(sql('008_tipe_kamar_log.sql'));
  await db.execute('UPDATE tipe_kamar SET harga_bulan = 1100000');
  const log = (await db.execute('SELECT tipe_id, tipe_kamar, no_kamar, tier, harga_lama, harga_baru FROM kamar_harga_log')).rows;
  assert.equal(log.length, 1);
  const t = (await db.execute('SELECT id FROM tipe_kamar')).rows[0].id;
  assert.deepEqual(
    [log[0].tipe_id, log[0].tipe_kamar, log[0].no_kamar, log[0].tier, log[0].harga_lama, log[0].harga_baru],
    [t, 'Tipe A', null, '1', 1000000, 1100000],
  );
});

test('log lama dari migrasi 006 tetap utuh setelah rebuild', async () => {
  const db = await siapkanLog();
  await db.execute('UPDATE kamar SET harga_bulan = 1200000 WHERE no_kamar = 1');
  const sebelum = await hitungLog(db);
  assert.equal(sebelum, 1);
  await db.executeMultiple(sql('008_tipe_kamar_log.sql'));
  assert.equal(await hitungLog(db), sebelum);
  const baris = (await db.execute('SELECT no_kamar, tier, harga_baru FROM kamar_harga_log')).rows[0];
  assert.deepEqual([baris.no_kamar, baris.tier, baris.harga_baru], [1, '1', 1200000]);
});

test('log tetap tidak bisa diubah atau dihapus', async () => {
  const db = await siapkanLog();
  await db.executeMultiple(sql('008_tipe_kamar_log.sql'));
  await db.execute('UPDATE tipe_kamar SET harga_bulan = 1100000');
  await assert.rejects(db.execute("UPDATE kamar_harga_log SET tier = '2'"), /tidak boleh diubah/);
  await assert.rejects(db.execute('DELETE FROM kamar_harga_log'), /tidak boleh dihapus/);
});
