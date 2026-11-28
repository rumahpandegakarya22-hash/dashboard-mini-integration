import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUji, jalankanMigrasi } from './db-uji';

const jumlah = async (db: Awaited<ReturnType<typeof dbUji>>, sql: string) => Number((await db.execute(sql)).rows[0][0]);

test('isi awal: 21 aturan, 6 tingkat, 10 angka umum; denda hanya di tingkat 4', async () => {
  const db = await dbUji();
  assert.equal(await jumlah(db, 'SELECT COUNT(*) FROM aturan_pelanggaran'), 21);
  assert.equal(await jumlah(db, 'SELECT COUNT(*) FROM tangga_sanksi'), 6);
  assert.equal(await jumlah(db, "SELECT COUNT(*) FROM app_config WHERE key LIKE 'poin\\_%' ESCAPE '\\'"), 10);
  assert.equal(await jumlah(db, 'SELECT SUM(denda) FROM tangga_sanksi'), 100000);
  assert.equal(await jumlah(db, 'SELECT ambang FROM tangga_sanksi WHERE akhiri_sewa = 1'), 6);
  const tamu = (await db.execute("SELECT poin, denda_satuan, satuan, batas_ulang FROM aturan_pelanggaran WHERE kode = 'B1'")).rows[0];
  assert.deepEqual([...Object.values(tamu)], [0, 300000, 'malam', 3]);
});

test('dijalankan ulang: tidak menggandakan dan tidak menimpa angka yang sudah diubah', async () => {
  const db = await dbUji();
  await db.execute("UPDATE aturan_pelanggaran SET poin = 5 WHERE kode = 'R1'");
  await db.execute("UPDATE app_config SET value = '120' WHERE key = 'poin_masa_hangus_hari'");
  await jalankanMigrasi(db, 'db/schema/040_poin_pelanggaran.sql');
  assert.equal(await jumlah(db, 'SELECT COUNT(*) FROM aturan_pelanggaran'), 21);
  assert.equal(await jumlah(db, "SELECT poin FROM aturan_pelanggaran WHERE kode = 'R1'"), 5);
  assert.equal(await jumlah(db, "SELECT value FROM app_config WHERE key = 'poin_masa_hangus_hari'"), 120);
});

test('sanksi yang sama dari satu catatan ditolak, termasuk denda per satuan', async () => {
  const db = await dbUji();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama) VALUES ('A', 'A')");
  await db.execute("INSERT INTO pelanggaran_peraturan (id, tanggal, id_penghuni, jenis, deskripsi) VALUES (1, '2026-12-01', 'A', 'x', 'x')");
  const sisip = "INSERT INTO sanksi_penghuni (id_penghuni, pelanggaran_id, jenis, nama, denda) VALUES ('A', 1, 'satuan', 'Tamu', 300000)";
  await db.execute(sisip);
  await assert.rejects(db.execute(sisip), /UNIQUE/i);
});

test('catatan lama tetap sah dan tidak berpoin', async () => {
  const db = await dbUji();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama) VALUES ('A', 'A')");
  await db.execute("INSERT INTO pelanggaran_peraturan (tanggal, id_penghuni, jenis, deskripsi) VALUES ('2026-10-01', 'A', 'Kegaduhan', 'x')");
  assert.equal((await db.execute('SELECT poin, status FROM pelanggaran_peraturan')).rows[0].poin, null);
});

test('dijalankan ulang: tingkat yang sudah dihapus Owner tidak hidup lagi', async () => {
  const db = await dbUji();
  await db.execute('DELETE FROM tangga_sanksi WHERE ambang IN (4, 6)');
  await jalankanMigrasi(db, 'db/schema/040_poin_pelanggaran.sql');
  assert.equal(await jumlah(db, 'SELECT COUNT(*) FROM tangga_sanksi'), 4);
  await db.execute('DELETE FROM tangga_sanksi');
  await jalankanMigrasi(db, 'db/schema/040_poin_pelanggaran.sql');
  assert.equal(await jumlah(db, 'SELECT COUNT(*) FROM tangga_sanksi'), 0);
});

test('catatan menyimpan salinan angka eskalasi', async () => {
  const kolom = (await (await dbUji()).execute("SELECT name FROM pragma_table_info('pelanggaran_peraturan')")).rows.map((r) => String(r.name));
  assert.ok(kolom.includes('jendela_eskalasi_hari') && kolom.includes('poin_eskalasi'));
});

