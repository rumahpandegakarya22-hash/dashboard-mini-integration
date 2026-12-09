/* Buka backup terenkripsi dari Drive menjadi berkas .sql.
   Pakai: BACKUP_KEY=<64 hex> npx tsx scripts/pulihkan-backup.ts <berkas.sql.gz.enc> [keluaran.sql]
   Lalu muat ke database kosong: turso db shell <nama> < keluaran.sql  (atau sqlite3 baru.db < keluaran.sql) */
import fs from 'node:fs';
import { dekripsi } from '../src/lib/backup/enkripsi';

const [masuk, keluar = masuk?.replace(/\.gz\.enc$|\.enc$/, '') + '.dekripsi.sql'] = process.argv.slice(2);
if (!masuk) {
  console.error('Pakai: npx tsx scripts/pulihkan-backup.ts <berkas.enc> [keluaran.sql]');
  process.exit(1);
}
fs.writeFileSync(keluar, dekripsi(fs.readFileSync(masuk)));
console.log('Selesai:', keluar);
