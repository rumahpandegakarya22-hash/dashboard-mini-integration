/** Tunggakan saat checkout: sewa lewat jatuh tempo (tenggang 7 hari, lewat itu prorata) + denda pelanggaran belum dibayar. */
import { turso } from './core/turso';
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
}

/** Lewat tenggang, seluruh hari sejak jatuh tempo ditagih (tarif bulanan / 30). */
export function sewaTertunggak(lunasSampai: string, tanggalCheckout: string, tarifBulanan: number): { hari: number; sewa: number } {
  const hari = Math.round((Date.parse(tanggalCheckout) - Date.parse(lunasSampai)) / 86_400_000);
  return hari > HARI_TENGGANG ? { hari, sewa: Math.round((tarifBulanan * hari) / 30) } : { hari: 0, sewa: 0 };
}

export async function hitungTunggakan(idPenghuni: string, tanggalCheckout: string): Promise<Tunggakan> {
  const db = turso();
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
