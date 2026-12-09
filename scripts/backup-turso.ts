/* Backup manual ke berkas .sql lokal (folder backups/ di-gitignore, berisi data pribadi).
   Backup terjadwal terenkripsi ke Drive: /api/cron/backup.
   Pakai: npx tsx scripts/backup-turso.ts [main|inventory] */
import './_env';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { dumpSql } from '../src/lib/backup/dump';

const SEMUA = [
  { nama: 'utama', url: process.env.TURSO_DATABASE_URL, token: process.env.TURSO_AUTH_TOKEN },
  { nama: 'inventory', url: process.env.INVENTORY_DATABASE_URL, token: process.env.INVENTORY_AUTH_TOKEN }
];
const arg = process.argv[2];
const target = arg ? SEMUA.filter((t) => t.nama.startsWith(arg === 'main' ? 'utama' : arg)) : SEMUA;

async function main() {
  const dir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  let gagal = 0;
  for (const t of target) {
    if (!t.url || !t.token) { console.error(`[SKIP] ${t.nama}: URL/token kosong`); gagal++; continue; }
    const db = createClient({ url: t.url, authToken: t.token });
    try {
      const { sql, tabel, baris } = await dumpSql(db, t.nama);
      const file = path.join(dir, `${t.nama}-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`);
      fs.writeFileSync(file, sql);
      console.log(`[ok] ${t.nama}: ${tabel} tabel, ${baris} baris -> ${path.relative(process.cwd(), file)}`);
    } catch (e) { console.error(`[GAGAL] ${t.nama}:`, e); gagal++; } finally { db.close(); }
  }
  if (gagal) process.exit(1);
}
main();
