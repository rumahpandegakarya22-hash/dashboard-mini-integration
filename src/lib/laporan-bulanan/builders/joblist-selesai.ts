import type { Client } from '@libsql/client';
import { turso } from '@/lib/core/turso';
import { argTanggal, kondisiTanggal } from '../tanggal';
import type { DailyTaskRow, Periode } from '../types';

// updated_at = waktu selesai (UTC); laporan memakai tanggal WIB.
const WIB = "datetime(COALESCE(updated_at, tanggal_input), '+7 hours')";
const tanya = (x: string[]) => x.map(() => '?').join(',');

/** Joblist (work_orders) berstatus Complete yang diselesaikan dalam periode, berbentuk baris tugas laporan. */
export async function ambilJoblistSelesai(divisi: string[], periode: Periode, db: Client = turso()): Promise<DailyTaskRow[]> {
  const res = await db.execute({
    sql: `SELECT id, date(${WIB}) AS tanggal, lokasi_item, deskripsi, completed_by, tujuan_divisi, target_deadline FROM work_orders
          WHERE status = 'Complete' AND tujuan_divisi IN (${tanya(divisi)}) AND ${kondisiTanggal(WIB)} ORDER BY 2, id`,
    args: [...divisi, ...argTanggal(periode)],
  });
  return res.rows.map((r) => ({
    id: Number(r.id),
    tanggal: String(r.tanggal),
    task: `WO-${r.id} · ${r.lokasi_item}: ${r.deskripsi}`,
    pic: r.completed_by == null ? null : String(r.completed_by),
    divisi: String(r.tujuan_divisi),
    deadline: r.target_deadline == null ? null : String(r.target_deadline),
    status: 'Complete' as const,
  }));
}

/** Joblist yang masuk dalam periode dan belum selesai. */
export async function hitungJoblistBelum(divisi: string[], periode: Periode, db: Client = turso()): Promise<number> {
  const res = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM work_orders WHERE status <> 'Complete' AND tujuan_divisi IN (${tanya(divisi)}) AND ${kondisiTanggal('tanggal_input')}`,
    args: [...divisi, ...argTanggal(periode)],
  });
  return Number(res.rows[0].n);
}
