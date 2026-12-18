/* Terapkan db-bi/migrasi ke database di BI_TURSO_DATABASE_URL.
   Pakai: npx tsx scripts/migrate-bi.ts            (dry-run)
          npx tsx scripts/migrate-bi.ts --commit    (menerapkan) */
import './_env';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { migrasiBi } from '../src/lib/bi/db';

async function main() {
  const url = process.env.BI_TURSO_DATABASE_URL;
  if (!url) { console.error('BI_TURSO_DATABASE_URL kosong.'); process.exit(1); }
  const db = createClient({ url, authToken: process.env.BI_TURSO_AUTH_TOKEN });
  if (!process.argv.includes('--commit')) {
    const sudah = await db.execute('SELECT nama FROM schema_migrations').then((r) => r.rows.map((x) => String(x.nama))).catch(() => [] as string[]);
    const file = fs.existsSync('db-bi/migrasi') ? fs.readdirSync('db-bi/migrasi').filter((f) => f.endsWith('.sql')).sort() : [];
    console.log('DRY-RUN. Belum diterapkan:', file.filter((f) => !sudah.includes(f)).join(', ') || '(tidak ada)');
    return;
  }
  console.log('Diterapkan:', (await migrasiBi(db)).join(', ') || '(tidak ada)');
}
main().finally(() => process.exit());
