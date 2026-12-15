/* Salin jurnal lama ke buku baru di database TURSO_DATABASE_URL.
   Pakai: npx tsx scripts/salin-riwayat.ts            (hanya memeriksa)
          npx tsx scripts/salin-riwayat.ts --commit --dp-terpakai=DP/1,DP/2   (menyalin jurnal dan tagihan, lalu membandingkan)
   --dp-terpakai= (kosong) berarti semua DP masih tersedia. Tanpa flag ini, --commit menolak jalan. */
import './_env';
import { createClient } from '@libsql/client';
import { bandingkanTagihan, daftarDp, salinTagihan } from '../src/lib/akuntansi/salin-tagihan';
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
    console.log('Daftar DP (saran dari jurnal lama, Anda yang menentukan):');
    console.table(await daftarDp(db));
    process.exitCode = galat.length ? 1 : 0;
    return;
  }
  const flag = process.argv.find((a) => a.startsWith('--dp-terpakai='));
  if (flag === undefined) { console.error('Tambahkan --dp-terpakai=<no_inv,...> (boleh kosong). Lihat daftar DP lewat dry-run.'); process.exit(1); }
  const dpTerpakai = flag.slice('--dp-terpakai='.length).split(',').map((x) => x.trim()).filter(Boolean);
  console.log(await salinRiwayat(db));
  console.log(await salinTagihan(db, { dpTerpakai, tanggal: new Date().toISOString().slice(0, 10) }));
  const selisih = await bandingkan(db);
  const selisihTagihan = await bandingkanTagihan(db);
  console.log(selisih.length ? selisih : 'Selisih jurnal: 0');
  console.log(selisihTagihan.length ? selisihTagihan : 'Selisih tagihan: 0');
  process.exitCode = selisih.length || selisihTagihan.length ? 1 : 0;
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
