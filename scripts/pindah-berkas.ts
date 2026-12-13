/* Pindahkan berkas unggahan lama dari Drive ke R2.
   Uji coba (tidak menulis apa pun):  npx tsx scripts/pindah-berkas.ts
   Jalankan:                          npx tsx scripts/pindah-berkas.ts --commit --peta <berkas.json>
   Batalkan tautan:                   npx tsx scripts/pindah-berkas.ts --batalkan <berkas.json> */
import './_env';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { berkasAktif } from '../src/lib/core/berkas';
import { driveClient, oauthTersedia, withRetry } from '../src/lib/core/google';
import { pindahBerkas, terapkanTautan, type AmbilDrive } from '../src/lib/pindah-berkas';

const arg = (nama: string) => {
  const i = process.argv.indexOf(nama);
  return i < 0 ? undefined : process.argv[i + 1];
};

const ambil: AmbilDrive = async (fileId) => {
  const meta = await withRetry(() => driveClient().files.get({ fileId, fields: 'mimeType', supportsAllDrives: true }));
  const isi = await withRetry(() => driveClient().files.get({ fileId, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }));
  return { isi: Buffer.from(isi.data as ArrayBuffer), mime: meta.data.mimeType || 'application/octet-stream' };
};

async function main() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) throw new Error('TURSO_DATABASE_URL kosong.');
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

  const batal = arg('--batalkan');
  if (batal) {
    console.log('Tautan dikembalikan:', await terapkanTautan(db, JSON.parse(fs.readFileSync(batal, 'utf8')), true));
    return;
  }
  const commit = process.argv.includes('--commit');
  const peta = arg('--peta');
  if (!oauthTersedia()) throw new Error('Isi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, dan GOOGLE_REFRESH_TOKEN di .env.local.');
  if (commit && (!berkasAktif() || !peta)) throw new Error('--commit butuh variabel R2 dan --peta <berkas.json>.');

  const h = await pindahBerkas(db, ambil, commit);
  console.log(`${commit ? 'DIJALANKAN' : 'UJI COBA'}: ${h.perubahan.length} tautan, ${h.jumlahBerkas} berkas, ${(h.byte / 1048576).toFixed(1)} MB`);
  const rekap: Record<string, number> = {};
  for (const p of h.perubahan) rekap[`${p.tabel}.${p.kolom}`] = (rekap[`${p.tabel}.${p.kolom}`] ?? 0) + 1;
  console.table(rekap);
  if (h.gagal.length) console.table(h.gagal);
  if (commit) {
    // Peta ditulis dulu supaya pembatalan selalu mungkin.
    fs.writeFileSync(peta!, JSON.stringify(h.perubahan, null, 1), { flag: 'wx' });
    console.log('Tautan diubah:', await terapkanTautan(db, h.perubahan), '| peta:', peta);
  }
}
main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
