import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';

let _db: Client | null = null;

/** Database BI: Turso terpisah dari database operasional. */
export function biDb(): Client {
  if (_db) return _db;
  const url = process.env.BI_TURSO_DATABASE_URL;
  if (!url) throw new Error('BI_TURSO_DATABASE_URL belum di-set di environment.');
  _db = createClient({ url, authToken: process.env.BI_TURSO_AUTH_TOKEN });
  return _db;
}

/** Menerapkan db-bi/migrasi/*.sql yang belum tercatat, urut nama. Aman diulang. */
export async function migrasiBi(db: Client, root = process.cwd()): Promise<string[]> {
  await db.execute('CREATE TABLE IF NOT EXISTS schema_migrations (nama TEXT PRIMARY KEY, diterapkan_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const sudah = new Set((await db.execute('SELECT nama FROM schema_migrations')).rows.map((r) => String(r.nama)));
  const dir = path.join(root, 'db-bi/migrasi');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : [];
  const baru: string[] = [];
  for (const f of files) {
    if (sudah.has(f)) continue;
    await db.executeMultiple(fs.readFileSync(path.join(dir, f), 'utf8'));
    await db.execute({ sql: 'INSERT INTO schema_migrations (nama) VALUES (?)', args: [f] });
    baru.push(f);
  }
  return baru;
}
