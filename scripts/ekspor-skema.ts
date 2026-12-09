/* Ekspor skema (tanpa data) dari database hidup ke berkas SQL. Hanya membaca sqlite_master.
   Pakai: npx tsx scripts/ekspor-skema.ts main db/schema/baseline.sql
          npx tsx scripts/ekspor-skema.ts inventory db/inventory/skema.sql */
import './_env';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';

const [which, out] = process.argv.slice(2);
const env = which === 'inventory' ? ['INVENTORY_DATABASE_URL', 'INVENTORY_AUTH_TOKEN'] : ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN'];
if (!out || !process.env[env[0]]) { console.error('Pakai: ekspor-skema.ts <main|inventory> <keluaran.sql>'); process.exit(1); }

async function main() {
const db = createClient({ url: process.env[env[0]]!, authToken: process.env[env[1]] });
const rs = await db.execute(
  `SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_litestream%' AND name NOT LIKE 'libsql_%'
   ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 WHEN 'view' THEN 2 ELSE 3 END, name`
);
const aman = (s: string) => s.replace(/^CREATE (TABLE|INDEX|UNIQUE INDEX|VIEW|TRIGGER) (?!IF NOT EXISTS)/i, 'CREATE $1 IF NOT EXISTS ');
const isi = [`-- Skema dasar (tanpa data), diekspor dari database hidup ${new Date().toISOString().slice(0, 10)}.`, ''];
for (const r of rs.rows) isi.push(`${aman(String(r.sql).trim())};`, '');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, isi.join('\n'));
console.log(`${rs.rows.length} objek -> ${out}`);
db.close();
}
main();
