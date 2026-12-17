import { pseudonim } from './dim';
import type { KonteksEtl } from './jalankan';

/** Segmen hanya 'pekerjaan' (Karyawati/Mahasiswi). Institusi, program studi, dan asal daerah sengaja tidak disalin. */
export async function muatSegmen(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> {
  const garam = process.env.BI_SALT;
  if (!garam) throw new Error('BI_SALT belum di-set di environment (garam pseudonim penghuni).');
  const rows = (await k.src.execute(`SELECT b.id_penghuni, p.pekerjaan FROM tr_pendaftaran p JOIN booking b ON b.no_booking = p.no_booking
    WHERE b.id_penghuni IS NOT NULL ORDER BY b.tanggal_booking`)).rows;
  // Pendaftaran terbaru per penghuni menang.
  const terakhir = new Map(rows.map((r) => [String(r.id_penghuni), String(r.pekerjaan)]));
  if (!terakhir.size) return { masuk: 0, gagal: 0 };
  const r = await k.bi.batch([...terakhir].map(([id, kerja]) => ({
    sql: 'UPDATE dim_tenant SET customer_segment = ? WHERE tenant_hash = ?', args: [kerja, pseudonim(id, garam)]
  })), 'write');
  return { masuk: r.reduce((a, x) => a + x.rowsAffected, 0), gagal: 0 };
}
