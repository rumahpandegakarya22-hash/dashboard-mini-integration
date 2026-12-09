/* Hak data pribadi penghuni (UU PDP No. 27/2022). Dijalankan Owner di komputer sendiri.
   npx tsx scripts/hak-data.ts ekspor <id_penghuni> [file.json]   -> salinan data penghuni
   npx tsx scripts/hak-data.ts kedaluwarsa                         -> penghuni lewat masa simpan
   npx tsx scripts/hak-data.ts anonimkan <id_penghuni> [--commit]  -> lepas identitas (dry-run tanpa --commit) */
import './_env';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { anonimkanPenghuni, eksporPenghuni, penghuniKedaluwarsa, RETENSI_TAHUN } from '../src/lib/privasi/penghuni';

const [perintah, id, keluaran] = process.argv.slice(2);
const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN });

async function main() {
  if (perintah === 'kedaluwarsa') {
    const daftar = await penghuniKedaluwarsa(db);
    console.log(daftar.length ? daftar.join('\n') : `Tidak ada penghuni keluar lebih dari ${RETENSI_TAHUN} tahun yang belum dianonimkan.`);
  } else if (perintah === 'ekspor' && id) {
    const data = await eksporPenghuni(db, id);
    await db.execute({ sql: "INSERT INTO log_hak_data (id_penghuni, tindakan, oleh) VALUES (?, 'ekspor', 'cli')", args: [id] });
    const teks = JSON.stringify(data, null, 2);
    if (keluaran) { fs.writeFileSync(keluaran, teks); console.log(`Ditulis ke ${keluaran}`); } else console.log(teks);
  } else if (perintah === 'anonimkan' && id) {
    if (!process.argv.includes('--commit')) { console.log(`DRY-RUN: ${id} akan dianonimkan. Tambahkan --commit.`); return; }
    const r = await anonimkanPenghuni(db, id, 'cli');
    console.log('Baris diubah:', r.diubah);
    if (r.berkas.length) console.log('Hapus manual dari Drive:\n' + r.berkas.join('\n'));
  } else {
    console.error('Pakai: ekspor <id> [file] | kedaluwarsa | anonimkan <id> [--commit]');
    process.exit(1);
  }
}
main().finally(() => process.exit());
