import type { Client } from '@libsql/client';

/** Isi data lama audit_log dikosongkan setelah 12 bulan (memuat data pribadi); barisnya dihapus setelah 24 bulan. */
export const BULAN_ISI_AUDIT = 12;
export const BULAN_LOG = 24;

const mundur = (bulan: number, dari: Date) => {
  const d = new Date(dari);
  d.setMonth(d.getMonth() - bulan);
  return d.toISOString().slice(0, 19).replace('T', ' ');
};

export async function terapkanRetensi(db: Client, sekarang = new Date()) {
  const isi = mundur(BULAN_ISI_AUDIT, sekarang);
  const hapus = mundur(BULAN_LOG, sekarang);
  const [a, b, c] = await db.batch(
    [
      { sql: 'UPDATE audit_log SET old_data = NULL, new_data = NULL WHERE ts < ? AND (old_data IS NOT NULL OR new_data IS NOT NULL)', args: [isi] },
      { sql: 'DELETE FROM audit_log WHERE ts < ?', args: [hapus] },
      { sql: 'DELETE FROM log_akses_berkas WHERE ts < ?', args: [hapus] }
    ],
    'write'
  );
  return { auditDikosongkan: a.rowsAffected, auditDihapus: b.rowsAffected, aksesDihapus: c.rowsAffected };
}

/** Umur backup terakhir dalam jam; null bila belum pernah. */
export function umurJam(iso: string | null, sekarang = new Date()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : (sekarang.getTime() - t) / 3_600_000;
}
