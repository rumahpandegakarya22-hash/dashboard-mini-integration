/* Langkah 8-11 siklus akuntansi: rekonsiliasi, penyesuaian, kunci dan buka periode. */
import type { Client, Transaction } from '@libsql/client';
import { parseDateISO } from '../core/validate';
import { postingPenyusutan } from '../laporan/penyusutan';
import { bukuBaru } from '../laporan/sumber';
import { sinkronInventory } from './inventory';
import type { Baris } from './jenis';
import { AkuntansiError, dalamTransaksi, saldoAkun, tulisTransaksi } from './posting';
import { alatBelumLengkap, susutkanAlat } from './susut';

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };
export const PERIODE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const akhirBulan = (periode: string) => {
  const [y, m] = periode.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const terkunci = async (db: Client | Transaction, periode: string) =>
  (await db.execute({ sql: 'SELECT 1 FROM akt_periode_tutup WHERE periode = ?', args: [periode] })).rows.length > 0;

export async function rekonsiliasi(
  db: Client,
  p: { periode: string; akun: number; saldoNyata: number; catatan?: string; oleh: string }
): Promise<{ saldoBuku: number; selisih: number }> {
  if (!PERIODE.test(p.periode) || !Number.isSafeInteger(p.saldoNyata) || p.saldoNyata < 0) tolak('Isian rekonsiliasi tidak valid.');
  if (await terkunci(db, p.periode)) tolak('Periode sudah dikunci.');
  if (!(await db.execute({ sql: 'SELECT 1 FROM akt_akun WHERE kode = ? AND kas_bank = 1', args: [p.akun] })).rows.length) tolak('Pilih akun kas atau bank.');
  const saldoBuku = await saldoAkun(db, p.akun, akhirBulan(p.periode));
  await db.execute({
    sql: `INSERT INTO akt_rekonsiliasi (periode, akun_kode, saldo_buku, saldo_nyata, catatan, oleh) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (periode, akun_kode) DO UPDATE SET saldo_buku = excluded.saldo_buku, saldo_nyata = excluded.saldo_nyata,
            catatan = excluded.catatan, oleh = excluded.oleh, dibuat_pada = CURRENT_TIMESTAMP`,
    args: [p.periode, p.akun, saldoBuku, p.saldoNyata, p.catatan?.trim() || null, p.oleh]
  });
  return { saldoBuku, selisih: p.saldoNyata - saldoBuku };
}

/** Saldo akun ini dipegang rincian tagihan, deposit, pembelian, dan stok. */
const DIPEGANG_RINCIAN = [1003, 2004, 2005, 2009];

export async function penyesuaian(
  db: Client,
  p: { id: string; tanggal: string; baris: Baris[]; alasan: string; lampiranId: string; oleh: string; hariIni: string }
): Promise<void> {
  if (!p.id) tolak('ID transaksi kosong.');
  if (!parseDateISO(p.tanggal) || p.tanggal > p.hariIni) tolak('Tanggal tidak valid.');
  if (!p.alasan?.trim()) tolak('Alasan penyesuaian wajib.');
  if (!p.lampiranId?.trim()) tolak('Lampiran bukti wajib.');
  const uang = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (p.baris.length < 2 || p.baris.some((b) => !uang(b.debit) || !uang(b.kredit) || (b.debit > 0) === (b.kredit > 0))) {
    tolak('Penyesuaian perlu minimal dua baris; tiap baris diisi debit atau kredit.');
  }
  await dalamTransaksi(db, async (tx) => {
    // Kirim ulang yang sama = berhasil; isi yang sudah diubah tidak boleh dilaporkan tersimpan.
    const lama = (await tx.execute({
      sql: 'SELECT t.tanggal, j.akun_kode, j.debit, j.kredit FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id WHERE t.id = ?',
      args: [p.id]
    })).rows;
    if (lama.length) {
      const sidik = (x: string[]) => x.sort().join('|');
      const sama = lama[0].tanggal === p.tanggal
        && sidik(lama.map((r) => `${r.akun_kode}:${r.debit}:${r.kredit}`)) === sidik(p.baris.map((b) => `${b.akun}:${b.debit}:${b.kredit}`));
      if (!sama) tolak('Penyesuaian ini sudah tersimpan dengan isi lain. Periksa daftar transaksi.');
      return;
    }
    for (const b of p.baris) {
      const a = (await tx.execute({ sql: 'SELECT nama, aktif, induk_kode FROM akt_akun WHERE kode = ?', args: [b.akun] })).rows[0];
      if (!a || !a.aktif) tolak(`Akun ${b.akun} tidak tersedia.`);
      if (DIPEGANG_RINCIAN.includes(b.akun) || [1004, 1503].includes(Number(a.induk_kode))) {
        tolak(`${a.nama} hanya berubah lewat menunya sendiri.`);
      }
    }
    await tulisTransaksi(tx, {
      id: p.id, tanggal: p.tanggal, jenis: 'penyesuaian', keterangan: `Penyesuaian: ${p.alasan.trim()}`,
      lampiranId: p.lampiranId, oleh: p.oleh, baris: p.baris
    });
  });
}

/** Penghalang yang bisa dibaca dari database utama saja (diperiksa ulang di dalam transaksi kunci). */
async function periksaBuku(db: Client | Transaction, periode: string, hariIni: string): Promise<string[]> {
  if (!PERIODE.test(periode)) return ['Periode tidak valid.'];
  const akhir = akhirBulan(periode);
  const hasil: string[] = [];
  if (await terkunci(db, periode)) hasil.push('Periode sudah dikunci.');
  if (akhir >= hariIni) hasil.push('Bulan ini belum berakhir.');

  const belum = (await db.execute({
    sql: `SELECT MIN(substr(tanggal, 1, 7)) AS p FROM akt_transaksi
          WHERE tanggal < ? AND substr(tanggal, 1, 7) NOT IN (SELECT periode FROM akt_periode_tutup)`,
    args: [`${periode}-01`]
  })).rows[0].p;
  if (belum) hasil.push(`Kunci dulu bulan sebelumnya (${belum}).`);

  const kas = (await db.execute({
    sql: `SELECT a.kode, a.nama, r.saldo_nyata,
                 EXISTS (SELECT 1 FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id
                         WHERE j.akun_kode = a.kode AND substr(t.tanggal, 1, 7) = ?) AS bergerak
          FROM akt_akun a LEFT JOIN akt_rekonsiliasi r ON r.akun_kode = a.kode AND r.periode = ?
          WHERE a.kas_bank = 1 ORDER BY a.kode`,
    args: [periode, periode]
  })).rows;
  for (const a of kas) {
    const saldo = await saldoAkun(db, Number(a.kode), akhir);
    if (!a.bergerak && saldo === 0) continue;
    if (a.saldo_nyata == null) hasil.push(`${a.nama} belum direkonsiliasi.`);
    else if (Number(a.saldo_nyata) !== saldo) hasil.push(`${a.nama}: saldo buku belum sama dengan saldo nyata.`);
  }

  if ((await saldoAkun(db, 2009, akhir)) !== 0) hasil.push('Masih ada pembelian belum dilengkapi.');
  if ((await db.execute('SELECT 1 FROM akt_transaksi_timpang LIMIT 1')).rows.length) hasil.push('Ada jurnal yang tidak seimbang.');
  return hasil;
}

/** Daftar penghalang; kosong = boleh dikunci. `inv` null bila database Inventory tidak tersambung. */
export async function periksaTutup(db: Client, inv: Client | null, periode: string, hariIni: string): Promise<string[]> {
  const hasil = await periksaBuku(db, periode, hariIni);
  const mulai = String((await db.execute("SELECT value FROM app_config WHERE key = 'inventory_mulai'")).rows[0]?.value ?? '');
  if (!inv || !mulai || periode < mulai.slice(0, 7)) return hasil;
  const { belumBernilai } = await sinkronInventory(db, inv, 'sistem');
  const alat = await alatBelumLengkap(inv);
  if (alat.length) hasil.push(`${alat.length} alat belum punya harga atau umur pakai.`);
  if (belumBernilai.length) hasil.push(`${belumBernilai.length} barang belum bernilai.`);
  return hasil;
}

export async function kunci(db: Client, inv: Client | null, p: { periode: string; oleh: string; hariIni: string }): Promise<void> {
  const awal = await periksaBuku(db, p.periode, p.hariIni);
  if (awal.includes('Periode tidak valid.') || akhirBulan(p.periode) >= p.hariIni) tolak(awal.join(' '));
  // Jurnal otomatis bulan itu harus masuk sebelum dikunci.
  if (bukuBaru()) await postingPenyusutan(p.periode, db);
  if (inv) {
    await sinkronInventory(db, inv, p.oleh);
    await susutkanAlat(db, inv, p.periode);
  }
  const penghalang = await periksaTutup(db, inv, p.periode, p.hariIni);
  if (penghalang.length) tolak(penghalang.join(' '));
  await dalamTransaksi(db, async (tx) => {
    const ulang = await periksaBuku(tx, p.periode, p.hariIni);
    if (ulang.length) tolak(ulang.join(' '));
    await tx.execute({ sql: 'INSERT INTO akt_periode_tutup (periode, dikunci_oleh) VALUES (?, ?)', args: [p.periode, p.oleh] });
  });
}

export async function bukaKunci(db: Client, p: { periode: string; alasan: string }): Promise<void> {
  if (!p.alasan?.trim()) tolak('Alasan buka kunci wajib.');
  await dalamTransaksi(db, async (tx) => {
    const akhir = (await tx.execute('SELECT MAX(periode) AS p FROM akt_periode_tutup')).rows[0].p;
    if (akhir !== p.periode) tolak('Hanya bulan terkunci yang paling akhir yang bisa dibuka.');
    await tx.execute({ sql: 'DELETE FROM akt_periode_tutup WHERE periode = ?', args: [p.periode] });
  });
}
