/* Jurnal umum, buku besar, dan neraca saldo. Semuanya dihitung dari akt_jurnal. */
import type { Client } from '@libsql/client';

export interface TransaksiBuku {
  id: string; tanggal: string; jenis: string; keterangan: string; lampiranId: string; oleh: string;
  membalikId: string | null; dibatalkan: boolean;
  baris: { akun: number; nama: string; debit: number; kredit: number }[];
}
type Rentang = { dari: string; sampai: string };
/** Jurnal yang dibuat sistem sendiri tiap bulan; banyak dan jarang dibaca satu per satu. */
export const JENIS_OTOMATIS = ['akui_pendapatan', 'susut', 'amortisasi', 'pemakaian'];
type OpsiJurnal = Rentang & { tanpaOtomatis?: boolean; batas?: number; mulai?: number };

export async function jurnalUmum(db: Client, p: OpsiJurnal): Promise<TransaksiBuku[]> {
  const saring = p.tanpaOtomatis ? ` AND t.jenis NOT IN (${JENIS_OTOMATIS.map(() => '?').join(',')})` : '';
  const args: (string | number)[] = [p.dari, p.sampai, ...(p.tanpaOtomatis ? JENIS_OTOMATIS : [])];
  const potong = p.batas ? ' LIMIT ? OFFSET ?' : '';
  if (p.batas) args.push(p.batas, p.mulai ?? 0);
  const r = await db.execute({
    sql: `SELECT t.id, t.tanggal, t.jenis, t.keterangan, t.lampiran_id, t.dibuat_oleh, t.membalik_id,
                 EXISTS (SELECT 1 FROM akt_transaksi b WHERE b.membalik_id = t.id) AS dibatalkan,
                 j.akun_kode, a.nama, j.debit, j.kredit
          FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id JOIN akt_akun a ON a.kode = j.akun_kode
          WHERE t.id IN (SELECT t.id FROM akt_transaksi t WHERE t.tanggal BETWEEN ? AND ?${saring} ORDER BY t.tanggal, t.rowid${potong})
          ORDER BY t.tanggal, t.rowid, j.id`,
    args
  });
  const hasil = new Map<string, TransaksiBuku>();
  for (const x of r.rows) {
    const id = String(x.id);
    let t = hasil.get(id);
    if (!t) {
      t = {
        id, tanggal: String(x.tanggal), jenis: String(x.jenis), keterangan: String(x.keterangan), lampiranId: String(x.lampiran_id ?? ''),
        oleh: String(x.dibuat_oleh), membalikId: x.membalik_id == null ? null : String(x.membalik_id), dibatalkan: !!x.dibatalkan, baris: []
      };
      hasil.set(id, t);
    }
    t.baris.push({ akun: Number(x.akun_kode), nama: String(x.nama), debit: Number(x.debit), kredit: Number(x.kredit) });
  }
  return [...hasil.values()];
}

export async function bukuBesar(db: Client, kode: number, p: Rentang) {
  const a = (await db.execute({ sql: 'SELECT saldo_normal FROM akt_akun WHERE kode = ?', args: [kode] })).rows[0];
  const arah = a?.saldo_normal === 'Kredit' ? -1 : 1;
  const awal = await db.execute({
    sql: `SELECT COALESCE(SUM(j.debit - j.kredit), 0) AS s FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id
          WHERE j.akun_kode = ? AND t.tanggal < ?`,
    args: [kode, p.dari]
  });
  const r = await db.execute({
    sql: `SELECT t.id, t.tanggal, t.keterangan, j.debit, j.kredit FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id
          WHERE j.akun_kode = ? AND t.tanggal BETWEEN ? AND ? ORDER BY t.tanggal, t.rowid, j.id`,
    args: [kode, p.dari, p.sampai]
  });
  const saldoAwal = arah * Number(awal.rows[0].s);
  let saldo = saldoAwal;
  const baris = r.rows.map((x) => {
    const debit = Number(x.debit), kredit = Number(x.kredit);
    saldo += arah * (debit - kredit);
    return { id: String(x.id), tanggal: String(x.tanggal), keterangan: String(x.keterangan), debit, kredit, saldo };
  });
  return { saldoAwal, saldoAkhir: saldo, baris };
}

export async function neracaSaldo(db: Client, sampai: string) {
  const r = await db.execute({
    sql: `SELECT a.kode, a.nama, SUM(j.debit - j.kredit) AS s
          FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id JOIN akt_akun a ON a.kode = j.akun_kode
          WHERE t.tanggal <= ? GROUP BY a.kode HAVING s <> 0 ORDER BY a.kode`,
    args: [sampai]
  });
  const baris = r.rows.map((x) => {
    const s = Number(x.s);
    return { kode: Number(x.kode), nama: String(x.nama), debit: s > 0 ? s : 0, kredit: s < 0 ? -s : 0 };
  });
  return {
    baris,
    totalDebit: baris.reduce((n, b) => n + b.debit, 0),
    totalKredit: baris.reduce((n, b) => n + b.kredit, 0)
  };
}
