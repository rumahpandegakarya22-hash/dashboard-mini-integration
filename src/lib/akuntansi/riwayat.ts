import type { Client } from '@libsql/client';
import { daftarKwitansi, kurangiHari, saldoTagihan, type SaldoTagihan } from './tagihan';

export interface Pembayaran { transaksiId: string; nominal: number; tanggal: string; jenis: string; nomor: string | null }
/** periodeSelesai = hari terakhir masa sewa (periodeAkhir di buku eksklusif). Null untuk tagihan tanpa periode. */
export type TagihanRiwayat = SaldoTagihan & { periodeAwal: string | null; periodeSelesai: string | null; pembayaran: Pembayaran[] };

/** Semua penghuni (aktif dulu, lalu alumni), urut nomor kamar. */
export async function daftarPenghuni(db: Client) {
  const r = await db.execute(
    `SELECT id_penghuni, nama, no_kamar, status, tanggal_mulai, tanggal_selesasi FROM occupancy_history
     ORDER BY CASE WHEN status = 'Check-in' THEN 0 ELSE 1 END, CAST(no_kamar AS INTEGER), id_penghuni DESC`
  );
  return r.rows.map((x) => ({
    id: String(x.id_penghuni ?? ''), nama: String(x.nama ?? ''), noKamar: String(x.no_kamar ?? ''), status: String(x.status ?? ''),
    tanggalMulai: String(x.tanggal_mulai ?? ''), tanggalSelesai: String(x.tanggal_selesasi ?? '')
  }));
}

/** Tagihan satu penghuni beserta pembayarannya, terbaru di atas; pembayaran yang di-void sudah tidak ikut. */
export async function riwayatPenghuni(db: Client, idPenghuni: string): Promise<TagihanRiwayat[]> {
  const [tagihan, kwitansi, awal] = await Promise.all([
    saldoTagihan(db, { idPenghuni }), daftarKwitansi(db),
    db.execute({ sql: 'SELECT id, periode_awal FROM akt_tagihan WHERE id_penghuni = ?', args: [idPenghuni] })
  ]);
  const mulai = new Map(awal.rows.map((x) => [Number(x.id), x.periode_awal == null ? null : String(x.periode_awal)]));
  return tagihan.sort((a, b) => b.id - a.id).map((t) => ({
    ...t,
    periodeAwal: mulai.get(t.id) ?? null,
    periodeSelesai: t.periodeAkhir ? kurangiHari(t.periodeAkhir) : null,
    pembayaran: kwitansi.filter((k) => k.tagihanId === t.id).reverse()
      .map(({ transaksiId, nominal, tanggal, jenis, nomor }) => ({ transaksiId, nominal, tanggal, jenis, nomor }))
  }));
}
