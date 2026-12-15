/* Kunci semua bulan lama di buku baru, sampai bulan sebelum bulan peralihan.
   Pakai: npx tsx scripts/kunci-bulan-lama.ts --sampai=2026-12            (hanya menampilkan rencana)
          npx tsx scripts/kunci-bulan-lama.ts --sampai=2026-12 --commit   (mengunci; menolak bila masih ada selisih) */
import './_env';
import { createClient } from '@libsql/client';
import { kunciBulanLama } from '../src/lib/akuntansi/latihan';
import { bandingkan, bandingkanBaris } from '../src/lib/akuntansi/salin';
import { bandingkanTagihan } from '../src/lib/akuntansi/salin-tagihan';

async function main() {
  const sampai = process.argv.find((a) => a.startsWith('--sampai='))?.slice('--sampai='.length);
  const url = process.env.TURSO_DATABASE_URL;
  if (!sampai || !url) { console.error('Pakai --sampai=YYYY-MM dan isi TURSO_DATABASE_URL.'); process.exit(1); }
  console.log('Database:', url.replace(/\?.*$/, ''));
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  const hariIni = new Date().toISOString().slice(0, 10);
  if (!process.argv.includes('--commit')) {
    const selisih = [...(await bandingkan(db)), ...(await bandingkanBaris(db)), ...(await bandingkanTagihan(db))];
    console.log(selisih.length ? `DRY-RUN. ${selisih.length} selisih; pengunci akan menolak.` : `DRY-RUN. Tanpa selisih; bulan sampai ${sampai} akan dikunci.`);
    process.exitCode = selisih.length ? 1 : 0;
    return;
  }
  console.log(await kunciBulanLama(db, { sampai, oleh: 'peralihan', hariIni }));
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => process.exit());
