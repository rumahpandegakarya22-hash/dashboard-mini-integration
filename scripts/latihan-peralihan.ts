/* Latihan penuh peralihan ke buku baru pada SALINAN cadangan, tidak pernah pada produksi.
   Pakai: npx tsx scripts/latihan-peralihan.ts backups/<berkas>.sql <berkas-db-sementara>
          LATIHAN_AUTH_TOKEN=<token> npx tsx scripts/latihan-peralihan.ts backups/<berkas>.sql <url-libsql> --remote-sementara
   Database target harus kosong (atau bekas latihan ini); database sementara berisi data pribadi, hapus setelah selesai.
   Keluar 1 bila ada selisih. */
import './_env';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { periksaTarget, selisihPenghuni } from '../src/lib/akuntansi/latihan';

const [cadangan, target] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const remote = process.argv.includes('--remote-sementara');
if (!cadangan || !target) { console.error('Pakai: npx tsx scripts/latihan-peralihan.ts <cadangan.sql> <target> [--remote-sementara]'); process.exit(1); }

const url = remote ? target : `file:${path.resolve(target).split(path.sep).join('/')}`;
const salah = periksaTarget({ url, remote, produksi: process.env.TURSO_DATABASE_URL });
if (salah) { console.error(salah); process.exit(1); }
const token = remote ? process.env.LATIHAN_AUTH_TOKEN : undefined;
if (remote && !token) { console.error('Isi LATIHAN_AUTH_TOKEN dengan token database sementara.'); process.exit(1); }

// Semua kode aplikasi membaca database lewat variabel ini; arahkan ke target dan matikan Inventory sebelum modul apa pun dimuat.
process.env.TURSO_DATABASE_URL = url;
process.env.TURSO_AUTH_TOKEN = token ?? '';
process.env.INVENTORY_DATABASE_URL = '';
process.env.INVENTORY_AUTH_TOKEN = '';
process.env.BUKU_BARU = '';

const jam = () => new Date().toISOString().slice(11, 19);
const log = (...a: unknown[]) => console.log(`[${jam()}]`, ...a);

async function main() {
  const db = createClient({ url, authToken: token });
  const tabel = (await db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")).rows.map((r) => String(r.name));
  if (tabel.length && !tabel.includes('latihan_peralihan')) { console.error('Database target tidak kosong dan bukan hasil latihan. Dihentikan.'); process.exit(1); }
  if (!tabel.length) {
    log('Memulihkan cadangan…');
    await db.executeMultiple(fs.readFileSync(cadangan, 'utf8'));
    await db.execute('CREATE TABLE latihan_peralihan (dibuat TEXT)');
    await db.execute({ sql: 'INSERT INTO latihan_peralihan VALUES (?)', args: [new Date().toISOString()] });
  } else log('Database latihan sudah ada; memulihkan dilewati.');

  const { migrasi } = await import('../src/lib/db/migrasi');
  log('Migrasi:', (await migrasi(db)).join(', ') || '(tidak ada)');

  const { akunTakDikenal, bacaLama, bandingkan, bandingkanBaris, masalah, salinRiwayat } = await import('../src/lib/akuntansi/salin');
  const { bandingkanTagihan, daftarDp, salinTagihan } = await import('../src/lib/akuntansi/salin-tagihan');
  const { postingPenyusutan } = await import('../src/lib/laporan/penyusutan');
  const hariIni = new Date().toISOString().slice(0, 10);

  // Laporan lama menyusutkan aset sampai bulan ini; lakukan sebelum disalin supaya kedua buku sama.
  await postingPenyusutan(hariIni.slice(0, 7), db);

  const galat = masalah(await bacaLama(db));
  const asing = await akunTakDikenal(db);
  if (galat.length || asing.length) { console.error('Data lama belum bisa disalin:', galat, asing); process.exit(1); }

  const dp = await daftarDp(db);
  const dpTerpakai = dp.filter((x) => x.saran === 'terpakai').map((x) => x.noInv);
  const periksa = dp.filter((x) => x.saran === 'periksa');
  if (periksa.length) log(`${periksa.length} DP perlu diputuskan pemilik; dalam latihan dianggap tersedia.`);

  log('Menyalin riwayat…', await salinRiwayat(db));
  log('Menyalin tagihan…', await salinTagihan(db, { dpTerpakai, tanggal: hariIni }));

  let selisih = 0;
  const lapor = (nama: string, hasil: unknown[]) => { selisih += hasil.length; log(`Selisih ${nama}:`, hasil.length ? hasil : 0); };
  lapor('mutasi akun per bulan', await bandingkan(db));
  lapor('baris jurnal', await bandingkanBaris(db));
  lapor('tagihan', await bandingkanTagihan(db));
  lapor('total dibayar per penghuni', await selisihPenghuni(db));
  lapor('jurnal tidak seimbang', (await db.execute('SELECT 1 FROM akt_transaksi_timpang')).rows);

  const rentang = (await db.execute('SELECT MIN(substr(tanggal, 1, 7)) a, MAX(substr(tanggal, 1, 7)) b FROM akt_transaksi')).rows[0];
  if (rentang?.a) {
    const { buildLabaRugi, buildArusKas, buildNeraca } = await import('../src/lib/laporan/generator');
    const { akhirBulan } = await import('../src/lib/akuntansi/tutup');
    const bulan: string[] = [];
    for (let [y, m] = String(rentang.a).split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= String(rentang.b); m === 12 ? (y++, (m = 1)) : m++) bulan.push(`${y}-${String(m).padStart(2, '0')}`);
    // Nama dan penggolongan baris boleh berubah (COA baru), jadi yang dibandingkan hanya baris total.
    type Br = { label: string; nilai: number | null; bold?: boolean };
    const total = (l: { baris: Br[] } | { sisi: { kiri: Br[]; kanan: Br[] } }) =>
      JSON.stringify(('baris' in l ? l.baris : [...l.sisi.kiri, ...l.sisi.kanan]).filter((r) => r.bold).map((r) => [r.label, r.nilai]));
    const beda: { bulan: string; laporan: string }[] = [];
    for (const b of bulan) {
      const dari = `${b}-01`, sampai = akhirBulan(b);
      for (const [nama, bangun] of [['laba rugi', () => buildLabaRugi(dari, sampai)], ['arus kas', () => buildArusKas(dari, sampai)], ['neraca', () => buildNeraca(sampai)]] as const) {
        process.env.BUKU_BARU = '';
        const lama = total(await bangun());
        process.env.BUKU_BARU = '1';
        const baru = total(await bangun());
        if (lama !== baru) beda.push({ bulan: b, laporan: nama });
      }
    }
    process.env.BUKU_BARU = '';
    log(`Laporan dibandingkan: ${bulan.length} bulan x 3 jenis.`);
    lapor('laporan lama vs baru', beda);
  }

  console.log(selisih ? `\nSelisih: ${selisih} (LATIHAN GAGAL)` : '\nSelisih: 0');
  process.exitCode = selisih ? 1 : 0;
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => process.exit());
