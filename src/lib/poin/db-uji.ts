/* Hanya dipakai tes: database :memory: dengan tabel dasar lalu migrasi 040. */

import fs from 'node:fs';
import { createClient, type Client } from '@libsql/client';

/** Pemecah statement yang sama dengan scripts/apply-schema.ts. */
const pecah = (sql: string) =>
  sql.split(/\r?\n/).map((l) => (l.trim().startsWith('--') ? '' : l)).join('\n').split(';').map((s) => s.trim()).filter(Boolean);

export async function jalankanMigrasi(db: Client, berkas: string, saring: (s: string) => boolean = () => true): Promise<void> {
  for (const s of pecah(fs.readFileSync(berkas, 'utf8')).filter(saring)) {
    try {
      await db.execute(s);
    } catch (e) {
      if (!/duplicate column name/i.test(String((e as Error).message))) throw e;
    }
  }
}

export async function dbUji(): Promise<Client> {
  const db = createClient({ url: ':memory:' });
  await db.execute('CREATE TABLE occupancy_history (id_penghuni TEXT PRIMARY KEY, nama TEXT)');
  await db.execute("CREATE TABLE app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', updated_by TEXT, updated_at TEXT DEFAULT (CURRENT_TIMESTAMP))");
  await jalankanMigrasi(db, 'db/schema/033_pelanggaran_kecelakaan.sql', (s) => /^CREATE TABLE/i.test(s));
  await jalankanMigrasi(db, 'db/schema/040_poin_pelanggaran.sql');
  return db;
}
