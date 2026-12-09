/* Membuat database uji dari baseline + seed awal + beberapa kamar. Dipanggil playwright.config sebelum server. */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { migrasi } from '../src/lib/db/migrasi';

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
  db.close();
}
main();
