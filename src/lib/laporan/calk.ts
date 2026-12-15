/* Catatan atas Laporan Keuangan: kebijakan akuntansi dan rincian saldo per tanggal. */
import { turso } from '../core/turso';
import type { Baris, LaporanTable } from './generator';

export const KEBIJAKAN_BAWAAN =
  'Laporan disusun dengan basis akrual mengikuti SAK EMKM. Aset tetap disusutkan dengan metode garis lurus. Persediaan dinilai dengan metode FIFO.';

async function saldoPer(sampai: string, syarat: string): Promise<{ label: string; n: number }[]> {
  const r = await turso().execute({
    sql: `SELECT a.nama, a.saldo_normal, COALESCE(SUM(j.debit - j.kredit), 0) AS n FROM akt_akun a
          JOIN akt_jurnal j ON j.akun_kode = a.kode JOIN akt_transaksi t ON t.id = j.transaksi_id
          WHERE t.tanggal <= ? AND ${syarat} GROUP BY a.kode HAVING n <> 0 ORDER BY a.kode`,
    args: [sampai]
  });
  return r.rows.map((x) => ({ label: String(x.nama), n: Number(x.n) }));
}

const tabel = (judul: string, isi: { label: string; n: number }[]): LaporanTable => {
  const baris: Baris[] = isi.map((x) => ({ label: x.label, nilai: x.n }));
  return { judul, baris: [...baris, { label: `Total ${judul.toLowerCase()}`, nilai: isi.reduce((s, x) => s + x.n, 0), bold: true }] };
};

export async function buildCalk(sampai: string): Promise<{ kebijakan: string; rincian: LaporanTable[] }> {
  const db = turso();
  const teks = (await db.execute("SELECT value FROM app_config WHERE key = 'calk_kebijakan'")).rows[0]?.value;
  // Akumulasi penyusutan bersaldo kredit, jadi tampil negatif.
  const aset = await saldoPer(sampai, '(a.kode BETWEEN 1501 AND 1599 OR a.induk_kode = 1503)');
  const utang = (await saldoPer(sampai, "a.kelompok = 'Liabilitas'")).map((x) => ({ ...x, n: -x.n }));
  const deposit = (await db.execute({
    sql: `SELECT t.id_penghuni AS id, SUM(j.kredit - j.debit) AS n,
                 (SELECT o.nama || ' (kamar ' || o.no_kamar || ')' FROM occupancy_history o WHERE o.id_penghuni = t.id_penghuni LIMIT 1) AS nama
          FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id
          WHERE j.akun_kode = 2005 AND t.tanggal <= ? GROUP BY t.id_penghuni HAVING n <> 0 ORDER BY nama`,
    args: [sampai]
  })).rows.map((x) => ({ label: String(x.nama ?? x.id ?? 'Tanpa data penghuni'), n: Number(x.n) }));
  return {
    kebijakan: String(teks ?? KEBIJAKAN_BAWAAN),
    rincian: [tabel('Aset tetap', aset), tabel('Utang', utang), tabel('Deposit jaminan per penghuni', deposit)]
  };
}
