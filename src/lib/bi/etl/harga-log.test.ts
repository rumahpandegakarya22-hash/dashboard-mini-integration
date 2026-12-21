import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUjiOps } from '../db-uji';

async function siap(): Promise<Client> {
  const db = await dbUjiOps();
  for (const n of [1, 2, 3]) {
    await db.execute({
      sql: "INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan, harga_2bulan, status) VALUES (?, ?, 'Standar', 1500000, 2900000, 'Kosong')",
      args: [`K${n}`, n]
    });
  }
  await db.execute("INSERT INTO tipe_kamar (nama, harga_bulan, harga_2bulan) VALUES ('Standar', 1500000, 2900000)");
  return db;
}
const idTipe = async (db: Client) => Number((await db.execute("SELECT id FROM tipe_kamar WHERE nama = 'Standar'")).rows[0].id);
const log = async (db: Client) => (await db.execute('SELECT no_kamar, tipe_id, tipe_kamar, tier, harga_lama, harga_baru FROM kamar_harga_log ORDER BY id')).rows;

test('ubah harga_bulan tipe mencatat satu baris untuk tipe itu', async () => {
  const db = await siap();
  await db.execute("UPDATE tipe_kamar SET harga_bulan = 1600000 WHERE nama = 'Standar'");
  const r = await log(db);
  assert.equal(r.length, 1);
  assert.deepEqual(
    [r[0].tier, Number(r[0].harga_lama), Number(r[0].harga_baru), r[0].tipe_kamar, r[0].no_kamar, Number(r[0].tipe_id)],
    ['1', 1500000, 1600000, 'Standar', null, await idTipe(db)]
  );
});

test('perubahan harga kamar (bukan tipe) tidak lagi mencatat log', async () => {
  const db = await siap();
  await db.execute("UPDATE kamar SET harga_bulan = 1600000 WHERE tipe_kamar = 'Standar'");
  assert.equal((await log(db)).length, 0);
});

test('nilai sama tidak mencatat', async () => {
  const db = await siap();
  await db.execute("UPDATE kamar SET harga_bulan = 1500000 WHERE tipe_kamar = 'Standar'");
  assert.equal((await log(db)).length, 0);
});

test('ubah kolom non-harga tidak mencatat', async () => {
  const db = await siap();
  await db.execute("UPDATE kamar SET status = 'Terisi'");
  assert.equal((await log(db)).length, 0);
});

test('dua kolom sekaligus: satu baris per tier yang berubah', async () => {
  const db = await siap();
  await db.execute("UPDATE tipe_kamar SET harga_bulan = 1600000, harga_2bulan = 3000000 WHERE nama = 'Standar'");
  const r = await log(db);
  assert.deepEqual(r.map((x) => x.tier).sort(), ['1', '2']);
  assert.ok(r.every((x) => x.no_kamar === null && x.tipe_kamar === 'Standar'));
});

test('log tidak bisa diubah atau dihapus', async () => {
  const db = await siap();
  await db.execute("UPDATE tipe_kamar SET harga_bulan = 1600000 WHERE nama = 'Standar'");
  assert.equal((await log(db)).length, 1);
  await assert.rejects(db.execute('UPDATE kamar_harga_log SET harga_baru = 1'), /log harga/);
  await assert.rejects(db.execute('DELETE FROM kamar_harga_log'), /log harga/);
});
