/* Membuat database uji dari baseline + seed awal + beberapa kamar. Dipanggil playwright.config sebelum server. */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { migrasi } from '../src/lib/db/migrasi';
import { skemaInventoryUji } from '../src/lib/inventory-uji';
import { migrasiBi } from '../src/lib/bi/db';

export const DB_UJI = path.join(process.cwd(), 'e2e/.tmp/uji.db');

async function main() {
  fs.mkdirSync(path.dirname(DB_UJI), { recursive: true });
  fs.rmSync(DB_UJI, { force: true });
  const db = createClient({ url: `file:${DB_UJI}` });
  await migrasi(db);
  await db.executeMultiple(fs.readFileSync('db/seed/awal.sql', 'utf8'));
  for (let i = 1; i <= 3; i++) {
    await db.execute({ sql: "INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan, status) VALUES (?, ?, 'Standar', 1500000, 'Kosong')", args: [`R${i}`, i] });
  }
  // Penghuni uji: trigger check-in mengisi occupancy_history dan active_tenant.
  await db.execute("INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan, status) VALUES ('KTD-99', 99, 'Standar', 1500000, 'Terisi')");
  await db.execute("INSERT INTO booking (no_booking, nama_penyewa, kamar_no, tgl_masuk, status_booking) VALUES ('UJI-99', 'Penghuni Tagihan', 99, date('now'), 'Check-in')");
  await db.execute("INSERT INTO app_config (key, value) VALUES ('inventory_mulai', '2026-01-01')");
  await db.execute('UPDATE kamar SET harga_2bulan = 2900000, harga_3bulan = 4300000, harga_6bulan = 8400000, harga_9bulan = 12300000, harga_tahun = 16000000');
  // Harga sewa dibaca lewat kamar.tipe_id, jadi kamar uji harus terhubung ke satu tipe.
  await db.execute("INSERT INTO tipe_kamar (nama, harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun, ukuran, kasur) VALUES ('Standar', 1500000, 2900000, 4300000, 8400000, 12300000, 16000000, '3x3', 'Single')");
  await db.execute("UPDATE kamar SET tipe_id = (SELECT id FROM tipe_kamar WHERE nama = 'Standar')");
  db.close();

  const berkasInv = path.join(path.dirname(DB_UJI), 'inv.db');
  fs.rmSync(berkasInv, { force: true });
  const inv = createClient({ url: `file:${berkasInv}` });
  await skemaInventoryUji(inv);
  await inv.execute("INSERT INTO materials (id, name, unit) VALUES (1, 'Sabun Uji', 'botol')");
  inv.close();

  const berkasBi = path.join(path.dirname(DB_UJI), 'bi.db');
  fs.rmSync(berkasBi, { force: true });
  const bi = createClient({ url: `file:${berkasBi}` });
  await migrasiBi(bi);
  bi.close();
}
main();
