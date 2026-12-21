import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { bacaHargaKamar } from './pembayaran-sewa-preview';

async function siapkan() {
  const db = createClient({ url: ':memory:' });
  await db.executeMultiple(fs.readFileSync('db/baseline.sql', 'utf8'));
  for (const f of ['006_kamar_harga_log.sql', '007_tipe_kamar.sql', '008_tipe_kamar_log.sql']) {
    await db.executeMultiple(fs.readFileSync(`db/migrasi/${f}`, 'utf8'));
  }
  return db;
}

test('bacaHargaKamar membaca harga_bulan dari tipe, bukan dari kamar', async () => {
  const db = await siapkan();
  await db.execute({
    sql: `INSERT INTO tipe_kamar (nama, harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun)
          VALUES ('Tipe A', 1000000, 1900000, 2800000, 5500000, 8000000, 10000000)`,
    args: [],
  });
  const id = Number((await db.execute("SELECT id FROM tipe_kamar WHERE nama = 'Tipe A'")).rows[0].id);
  await db.execute({
    sql: 'INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, tipe_id, harga_bulan) VALUES (?, ?, ?, ?, ?)',
    args: ['K1', 1, 'Tipe A', id, 111],
  });
  assert.deepEqual(await bacaHargaKamar(db, 1), { tipe: 'Tipe A', hargaBulan: 1000000 });
  await db.execute({ sql: 'UPDATE tipe_kamar SET harga_bulan = ? WHERE id = ?', args: [1500000, id] });
  assert.deepEqual(await bacaHargaKamar(db, 1), { tipe: 'Tipe A', hargaBulan: 1500000 });
  assert.equal(await bacaHargaKamar(db, 99), null);
});
