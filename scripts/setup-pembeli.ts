/* Menyiapkan database KOSONG untuk pembeli baru: skema, data awal, dan daftar kamar.
   Pakai: npx tsx scripts/setup-pembeli.ts --awalan XYZ --kamar 20 --commit
   Tanpa --commit hanya menampilkan rencana. Menolak database yang sudah berisi kamar.
   Awalan harus sama dengan NEXT_PUBLIC_AWALAN_ID di env. */
import './_env';
import fs from 'node:fs';
import { createClient } from '@libsql/client';
import { migrasi } from '../src/lib/db/migrasi';

const arg = (k: string) => process.argv[process.argv.indexOf(`--${k}`) + 1];
const awalan = (arg('awalan') || '').toUpperCase();
const jumlah = Number(arg('kamar'));
const commit = process.argv.includes('--commit');

async function main() {
  if (!/^[A-Z]{2,5}$/.test(awalan) || !Number.isInteger(jumlah) || jumlah < 1 || jumlah > 999) {
    console.error('Pakai: setup-pembeli.ts --awalan <2-5 huruf> --kamar <jumlah> [--commit]');
    process.exit(1);
  }
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) { console.error('TURSO_DATABASE_URL kosong.'); process.exit(1); }
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

  const sudahAda = await db.execute('SELECT count(*) c FROM kamar').then((r) => Number(r.rows[0].c), () => 0);
  if (sudahAda > 0) { console.error(`Database sudah berisi ${sudahAda} kamar. Setup hanya untuk database baru.`); process.exit(1); }

  console.log(`Rencana: skema + data awal + ${jumlah} kamar dengan awalan ${awalan}-  ke ${url}`);
  if (!commit) { console.log('DRY-RUN. Tambahkan --commit untuk menerapkan.'); return; }

  await migrasi(db, process.cwd(), awalan);
  await db.executeMultiple(fs.readFileSync('db/seed/awal.sql', 'utf8'));
  for (let n = 1; n <= jumlah; n++) {
    await db.execute({ sql: "INSERT OR IGNORE INTO kamar (id_kamar, no_kamar, status) VALUES (?, ?, 'Kosong')", args: [`${awalan}-${n}`, n] });
  }
  console.log(`Selesai. Berikutnya:
  1. npx tsx scripts/seed-settings.ts --commit        (isi pilihan dropdown)
  2. Isi tipe, lantai, dan harga kamar di menu Admin > Kamar
  3. Isi rekening pembayaran di Admin > Rekening
  4. Daftar akun Owner lewat halaman sign-up, lalu: npx tsx scripts/bootstrap-owner.ts <username>`);
}
main().finally(() => process.exit());
