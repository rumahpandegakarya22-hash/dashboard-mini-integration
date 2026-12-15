/* Salin jurnal lama ke buku baru di database TURSO_DATABASE_URL.
   Pakai: npx tsx scripts/salin-riwayat.ts            (hanya memeriksa)
          npx tsx scripts/salin-riwayat.ts --commit   (menyalin, lalu membandingkan) */
import './_env';
import { createClient } from '@libsql/client';
import { akunTakDikenal, bacaLama, bandingkan, masalah, salinRiwayat } from '../src/lib/akuntansi/salin';

async function main() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) { console.error('TURSO_DATABASE_URL kosong.'); process.exit(1); }
  console.log('Database:', url.replace(/\?.*$/, ''));
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  if (!process.argv.includes('--commit')) {
    const baris = await bacaLama(db);
    const galat = masalah(baris);
    console.log(`DRY-RUN. ${baris.length} baris jurnal lama, ${galat.length} masalah.`);
    for (const g of galat) console.log(' -', g);
    const asing = await akunTakDikenal(db);
    if (asing.length) console.table(asing);
    process.exitCode = galat.length ? 1 : 0;
    return;
  }
  console.log(await salinRiwayat(db));
  const selisih = await bandingkan(db);
  console.log(selisih.length ? selisih : 'Selisih: 0');
  process.exitCode = selisih.length ? 1 : 0;
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
