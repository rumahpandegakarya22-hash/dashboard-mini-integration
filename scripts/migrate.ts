/* Terapkan baseline dan migrasi ke database di TURSO_DATABASE_URL.
   Pakai: npx tsx scripts/migrate.ts            (dry-run: hanya menampilkan rencana)
          npx tsx scripts/migrate.ts --commit    (menerapkan) */
import './_env';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { migrasi } from '../src/lib/db/migrasi';

async function main() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) { console.error('TURSO_DATABASE_URL kosong.'); process.exit(1); }
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  if (!process.argv.includes('--commit')) {
    const sudah = await db.execute('SELECT nama FROM schema_migrations').then((r) => r.rows.map((x) => String(x.nama))).catch(() => [] as string[]);
    const file = fs.existsSync('db/migrasi') ? fs.readdirSync('db/migrasi').filter((f) => f.endsWith('.sql')).sort() : [];
    console.log('DRY-RUN. Belum diterapkan:', [...(sudah.includes('baseline') ? [] : ['baseline']), ...file.filter((f) => !sudah.includes(f))].join(', ') || '(tidak ada)');
    return;
  }
  console.log('Diterapkan:', (await migrasi(db)).join(', ') || '(tidak ada)');
}
main().finally(() => process.exit());
