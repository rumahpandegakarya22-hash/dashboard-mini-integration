import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { migrasi } from './migrasi';

const tabel = async (db: ReturnType<typeof createClient>) =>
  (await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).rows.map((r) => String(r.name));

test('database kosong dibuat dari baseline, dua kali jalan tidak mengubah apa pun', async () => {
  const db = createClient({ url: ':memory:' });
  const a = await migrasi(db);
  assert.equal(a[0], 'baseline');
  const t = await tabel(db);
  for (const n of ['kamar', 'booking', 'invoice_sewa', 'jurnal_transaksi', 'coa', 'app_config', 'schema_migrations']) assert.ok(t.includes(n), n);
  assert.deepEqual(await migrasi(db), []);
  assert.deepEqual(await tabel(db), t);
});

test('trigger check-in ikut terbentuk', async () => {
  const db = createClient({ url: ':memory:' });
  await migrasi(db);
  const n = (await db.execute("SELECT count(*) c FROM sqlite_master WHERE type='trigger'")).rows[0].c;
  assert.ok(Number(n) >= 1);
});

test('database lama yang sudah berisi tabel hanya mencatat baseline', async () => {
  const db = createClient({ url: ':memory:' });
  await db.execute('CREATE TABLE kamar (no_kamar TEXT, tipe_kamar TEXT, harga_bulan INTEGER, harga_2bulan INTEGER, harga_3bulan INTEGER, harga_6bulan INTEGER, harga_9bulan INTEGER, harga_tahun INTEGER, luas_m2 REAL, fasilitas TEXT)');
  // Database lama pasti punya work_orders (dibuat ulang oleh migrasi 002).
  await db.execute(fs.readFileSync('db/baseline.sql', 'utf8').match(/CREATE TABLE IF NOT EXISTS "work_orders"[\s\S]*?;/)![0]);
  // Juga booking dan occupancy_history (ditambah kolom oleh migrasi 010).
  await db.execute('CREATE TABLE booking (no_booking TEXT)');
  await db.execute('CREATE TABLE occupancy_history (id_penghuni TEXT)');
  const a = await migrasi(db);
  assert.match(a[0], /dicatat/);
  // baseline hanya dicatat; migrasi sesudahnya tetap berjalan
  assert.deepEqual(await tabel(db), ['akt_akun', 'akt_alokasi', 'akt_jadwal_cicilan', 'akt_jurnal', 'akt_periode_tutup', 'akt_rekonsiliasi', 'akt_tagihan', 'akt_transaksi', 'booking', 'kamar', 'kamar_harga_log', 'log_akses_berkas', 'log_hak_data', 'occupancy_history', 'schema_migrations', 'tipe_kamar', 'work_orders']);
});

test('seed awal bisa dijalankan setelah baseline dan aman diulang', async () => {
  const db = createClient({ url: ':memory:' });
  await migrasi(db);
  const sql = fs.readFileSync('db/seed/awal.sql', 'utf8');
  await db.executeMultiple(sql);
  await db.executeMultiple(sql);
  const c = Number((await db.execute('SELECT count(*) c FROM coa')).rows[0].c);
  assert.ok(c > 100);
});

test('awalan ID pembeli menggantikan KTD di trigger', async () => {
  const db = createClient({ url: ':memory:' });
  await migrasi(db, process.cwd(), 'XYZ');
  const sql = (await db.execute("SELECT group_concat(sql, ' ') s FROM sqlite_master WHERE type='trigger'")).rows[0].s as string;
  assert.ok(sql.includes("'XYZ-'"));
  assert.ok(!sql.includes('KTD-'));
});

test('skema akuntansi: 51 akun, akun sistem tidak bisa dihapus', async () => {
  const db = createClient({ url: ':memory:' });
  await migrasi(db);
  assert.equal(Number((await db.execute('SELECT count(*) c FROM akt_akun')).rows[0].c), 51);
  await assert.rejects(db.execute('DELETE FROM akt_akun WHERE kode = 2004'), /terpakai/);
});
