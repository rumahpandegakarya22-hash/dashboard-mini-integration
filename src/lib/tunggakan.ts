/** Tunggakan saat checkout: sewa lewat jatuh tempo (tenggang 7 hari, lewat itu prorata) + denda pelanggaran belum dibayar. */
import type { Client } from '@libsql/client';
import { turso } from './core/turso';
import { saldoTagihan } from './akuntansi/tagihan';
import { bukuBaru } from './laporan/sumber';
import { AKUN_DEPOSIT, dendaTerbuka } from './deposit';

export const HARI_TENGGANG = 7;

export interface Tunggakan {
  /** false = belum pernah ada pembayaran sewa, jadi sewa tertunggak tidak bisa dihitung. `sewa` = 0. */
  sewaTerhitung: boolean;
  lunasSampai: string | null;
  hari: number;
  sewa: number;
  denda: number;
  total: number;
  /** Buku baru: sewa hari lewat periode yang belum ditagih; sudah termasuk `sewa`. */
  prorata?: number;
}

/** Lewat tenggang, seluruh hari sejak jatuh tempo ditagih (tarif bulanan / 30). */
export function sewaTertunggak(lunasSampai: string, tanggalCheckout: string, tarifBulanan: number): { hari: number; sewa: number } {
  const hari = Math.round((Date.parse(tanggalCheckout) - Date.parse(lunasSampai)) / 86_400_000);
  return hari > HARI_TENGGANG ? { hari, sewa: Math.round((tarifBulanan * hari) / 30) } : { hari: 0, sewa: 0 };
}

export async function hitungTunggakanBaru(db: Client, idPenghuni: string, tanggalCheckout: string): Promise<Tunggakan> {
  const terbuka = await saldoTagihan(db, { idPenghuni, terbuka: true });
  const jumlah = (denda: boolean) => terbuka.filter((t) => (t.jenis === 'denda') === denda).reduce((n, t) => n + t.sisa, 0);
  const inv = (await db.execute({
    sql: `SELECT periode_akhir, COALESCE(harga_sewa, 0) + COALESCE(tambahan_listrik, 0) AS tarif FROM invoice_sewa
          WHERE id_penghuni = ? AND void_pada IS NULL AND periode_akhir IS NOT NULL ORDER BY periode_akhir DESC, id DESC LIMIT 1`,
    args: [idPenghuni]
  })).rows[0];
  const tarif = Number(inv?.tarif ?? 0);
  const lunasSampai = inv ? String(inv.periode_akhir) : null;
  const sewaTerhitung = lunasSampai !== null && tarif > 0;
  const sudah = await db.execute({
    sql: "SELECT 1 FROM akt_tagihan WHERE id_penghuni = ? AND void_pada IS NULL AND nomor LIKE 'PRORATA-%'",
    args: [idPenghuni]
  });
  const lewat = sewaTerhitung && !sudah.rows.length ? sewaTertunggak(lunasSampai, tanggalCheckout, tarif) : { hari: 0, sewa: 0 };
  const sewa = jumlah(false) + lewat.sewa;
  const denda = jumlah(true);
  return { sewaTerhitung, lunasSampai, hari: lewat.hari, sewa, denda, total: sewa + denda, prorata: lewat.sewa };
}

export async function hitungTunggakan(idPenghuni: string, tanggalCheckout: string): Promise<Tunggakan> {
  const db = turso();
  if (bukuBaru()) return hitungTunggakanBaru(db, idPenghuni, tanggalCheckout);
  const bayar = await db.execute({
    sql: `SELECT p.periode_akhir, COALESCE(i.harga_sewa, 0) + COALESCE(i.tambahan_listrik, 0) AS tarif
          FROM payment p JOIN invoice_sewa i ON i.id = p.invoice_sewa_id
          WHERE p.id_penghuni = ? AND p.status = 'Paid' AND p.periode_akhir IS NOT NULL
          ORDER BY p.periode_akhir DESC LIMIT 1`,
    args: [idPenghuni]
  });
  const denda = (await dendaTerbuka(db, idPenghuni)).reduce((n, x) => n + x.sisa, 0);
  const dipotong = await db.execute({
    sql: `SELECT COALESCE(SUM(nominal), 0) AS n FROM jurnal_transaksi
          WHERE akun_kredit_kode = ? AND void_dari IS NULL AND dibalik_oleh IS NULL
            AND grup_id IN (SELECT 'DEPPOT-' || id FROM kondisi_kamar WHERE id_penghuni = ?)`,
    args: [AKUN_DEPOSIT.sewa, idPenghuni]
  });
  const tarif = Number(bayar.rows[0]?.tarif ?? 0);
  const lunasSampai = bayar.rows[0] ? String(bayar.rows[0].periode_akhir) : null;
  const sewaTerhitung = lunasSampai !== null && tarif > 0;
  const s = sewaTerhitung ? sewaTertunggak(lunasSampai, tanggalCheckout, tarif) : { hari: 0, sewa: 0 };
  s.sewa = Math.max(0, s.sewa - Number(dipotong.rows[0].n));
  return { sewaTerhitung, lunasSampai, ...s, denda, total: s.sewa + denda };
}
