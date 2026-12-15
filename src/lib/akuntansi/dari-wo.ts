import type { Client } from '@libsql/client';

/** Tautan "Catat Pengeluaran" dari joblist Finance hanya membawa woId; isi form dibaca dari work order-nya. */
export const bacaWoId = (sp: Record<string, string | string[] | undefined>): number | null => {
  const id = typeof sp.woId === 'string' ? Number(sp.woId) : 0;
  return Number.isInteger(id) && id > 0 ? id : null;
};

export async function muatDariWo(db: Pick<Client, 'execute'>, woId: number | null) {
  if (!woId) return null;
  const r = await db.execute({
    sql: `SELECT tanggal_input, nominal, deskripsi, lokasi_item, ref_tiket FROM work_orders
          WHERE id = ? AND tujuan_divisi = 'Finance' AND status != 'Complete'`,
    args: [woId]
  });
  const w = r.rows[0];
  if (!w) return null;
  const tanggal = String(w.tanggal_input ?? '').slice(0, 10);
  const nominal = Number(w.nominal);
  return {
    woId,
    tanggal: /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? tanggal : undefined,
    nominal: Number.isInteger(nominal) && nominal > 0 ? nominal : undefined,
    keterangan: `${w.deskripsi ?? ''} — ${w.lokasi_item ?? ''}${w.ref_tiket ? ` (${w.ref_tiket})` : ''}`.slice(0, 300)
  };
}
