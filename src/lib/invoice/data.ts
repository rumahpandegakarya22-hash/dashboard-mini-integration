import { turso } from '../core/turso';

export type InvoiceSewa = {
  no_inv: string;
  id_penghuni: string | null;
  nama: string;
  email: string | null;
  no_hp?: string | null;
  tanggal_pembayaran: string | null;
  periode_awal: string | null;
  periode_akhir: string | null;
  no_kamar: string;
  tipe_kamar: string | null;
  jumlah_bulan: number | null;
  jumlah_denda: number | null;
  harga_sewa: number | null;
  tambahan_listrik: number | null;
  denda: number | null;
  total_sewa: number | null;
  total_listrik: number | null;
  total_denda: number | null;
  diskon: number | null;
  pajak: number | null;
  subtotal: number | null;
  grand_total: number | null;
};

/** Tagihan di luar sewa (listrik, selisih kamar, lain-lain), dicetak dengan template yang sama. */
export type InvoiceTagihan = {
  no_inv: string; id_penghuni: string; nama: string; email: string | null; no_hp?: string | null; no_kamar: string;
  jenis: string; keterangan: string; tanggal: string; periode_awal: string | null; periode_akhir: string | null;
  subtotal: number; diskon: number; pajak: number; grand_total: number;
};

export type InvoiceDp = {
  no_inv: string;
  id_penghuni: string | null;
  nama: string;
  email: string | null;
  no_hp?: string | null;
  tanggal_pembayaran: string | null;
  no_kamar: string;
  tipe_kamar: string | null;
  jumlah: number | null;
  harga_kamar: number | null;
  subtotal: number | null;
  pajak: number | null;
  diskon: number | null;
  grand_total: number | null;
};

/**
 * Ambil invoice dari Turso berdasarkan nomor invoice. Menggantikan pembacaan
 * yang dulu dilakukan Apps Script lewat HTTP API Turso.
 *
 * invoice_sewa.no_inv TIDAK unik di schema (beda dengan invoice_dp), jadi
 * sengaja ambil baris terbaru — id terbesar — bukan LIMIT 1 tanpa urutan.
 */
export async function getInvoiceSewa(noInv: string): Promise<InvoiceSewa | null> {
  const res = await turso().execute({
    sql: `SELECT no_inv, id_penghuni, nama, email, tanggal_pembayaran, periode_awal, periode_akhir, no_kamar, tipe_kamar,
                 jumlah_bulan, jumlah_denda, harga_sewa, tambahan_listrik, denda, total_sewa, total_listrik,
                 total_denda, diskon, pajak, subtotal, grand_total,
                 COALESCE((SELECT no_hp FROM active_tenant WHERE id_penghuni = invoice_sewa.id_penghuni), (SELECT no_hp FROM booking WHERE id_penghuni = invoice_sewa.id_penghuni ORDER BY rowid DESC LIMIT 1)) AS no_hp
          FROM invoice_sewa WHERE no_inv = ? ORDER BY id DESC LIMIT 1`,
    args: [noInv]
  });
  return (res.rows[0] as unknown as InvoiceSewa) ?? null;
}

export async function getInvoiceTagihan(nomor: string): Promise<InvoiceTagihan | null> {
  const res = await turso().execute({
    sql: `SELECT g.nomor AS no_inv, g.id_penghuni, o.nama, o.no_kamar, g.jenis, COALESCE(g.keterangan, '') AS keterangan,
                 g.periode_awal, g.periode_akhir, g.bruto AS subtotal, g.diskon, g.pajak, g.total AS grand_total,
                 COALESCE((SELECT MAX(x.tanggal) FROM akt_alokasi a JOIN akt_transaksi x ON x.id = a.transaksi_id
                           WHERE a.tagihan_id = g.id), t.tanggal) AS tanggal,
                 COALESCE((SELECT email FROM active_tenant WHERE id_penghuni = g.id_penghuni),
                          (SELECT email FROM invoice_sewa WHERE id_penghuni = g.id_penghuni ORDER BY id DESC LIMIT 1)) AS email,
                 COALESCE((SELECT no_hp FROM active_tenant WHERE id_penghuni = g.id_penghuni), (SELECT no_hp FROM booking WHERE id_penghuni = g.id_penghuni ORDER BY rowid DESC LIMIT 1)) AS no_hp
          FROM akt_tagihan g JOIN akt_transaksi t ON t.id = g.transaksi_id
          JOIN occupancy_history o ON o.id_penghuni = g.id_penghuni WHERE g.nomor = ?`,
    args: [nomor]
  });
  return (res.rows[0] as unknown as InvoiceTagihan) ?? null;
}

export async function getInvoiceDp(noInv: string): Promise<InvoiceDp | null> {
  const res = await turso().execute({
    sql: `SELECT no_inv, id_penghuni, nama, email, tanggal_pembayaran, no_kamar, tipe_kamar, jumlah,
                 harga_kamar, subtotal, pajak, diskon, grand_total,
                 COALESCE((SELECT no_hp FROM active_tenant WHERE id_penghuni = invoice_dp.id_penghuni), (SELECT no_hp FROM booking WHERE id_penghuni = invoice_dp.id_penghuni ORDER BY rowid DESC LIMIT 1)) AS no_hp
          FROM invoice_dp WHERE no_inv = ? ORDER BY id DESC LIMIT 1`,
    args: [noInv]
  });
  return (res.rows[0] as unknown as InvoiceDp) ?? null;
}
