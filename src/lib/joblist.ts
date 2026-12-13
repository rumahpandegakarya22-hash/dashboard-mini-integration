// Joblist work order: WO yang harus dikerjakan divisi user, tampil di home (logbook + papan kartu).
// Alur status: Pending (Masuk) → In Progress (Dikerjakan, PIC otomatis) → Complete (Selesai).
// Ubah status khusus divisi tujuan. Owner mengerjakan WO tujuan 'Owner' dan memantau yang prioritas tinggi.

import type { Client } from '@libsql/client';
import { turso, TASK_STATUS } from './core/turso';
import { ROLE_DIVISI, type Role } from './core/roles';
import { pastikanSkema, sinkronMaintenanceWo } from './kamar-maintenance';

export interface WorkOrderRow {
  id: number;
  tanggalInput: string;
  petugas: string;
  divisiAsal: string;
  lokasiItem: string;
  kategori: string;
  deskripsi: string;
  prioritas: string;
  tujuanDivisi: string;
  targetDeadline: string | null;
  catatan: string | null;
  buktiFotoUrl: string | null;
  pic: string | null; // staf yang mengambil pekerjaan (diisi otomatis saat status → In Progress)
  completedBy: string | null; // staf yang menyelesaikan (diisi saat → Complete, kosong lagi kalau dibuka ulang)
  status: string;
  nominal: number | null; // biaya maintenance (WO tujuan Finance) — dikonversi Finance jadi pengeluaran
  refTiket: string | null; // id_tiket maintenance asal (audit trail)
  diubah: string; // untuk mengurutkan kolom Selesai
}

/** Divisi yang joblist-nya dikerjakan role ini. */
export function joblistDivisi(role: Role): string[] {
  return ROLE_DIVISI[role] ?? [];
}

/** pantau (Owner): selain tugas sendiri, ikut yang prioritas Tinggi/Darurat dari semua divisi. */
export async function getJoblist(divisi: string[], pantau = false, db: Client = turso()): Promise<WorkOrderRow[]> {
  if (!divisi.length) return [];
  const base = `SELECT id, tanggal_input, petugas, divisi_asal, lokasi_item, kategori, deskripsi,
                       prioritas, tujuan_divisi, target_deadline, catatan, bukti_foto_url, pic, completed_by, status,
                       nominal, ref_tiket, COALESCE(updated_at, tanggal_input) AS diubah
                FROM work_orders`;
  const order = `ORDER BY CASE status WHEN 'Pending' THEN 0 WHEN 'In Progress' THEN 1 ELSE 2 END,
                          CASE prioritas WHEN 'Darurat' THEN 0 WHEN 'Tinggi' THEN 1 WHEN 'Sedang' THEN 2 ELSE 3 END,
                          COALESCE(target_deadline, '9999') ASC, id DESC`;
  // Pekerjaan selesai hilang dari beranda setelah 7 hari.
  const res = await db.execute({
    sql: `${base} WHERE (status <> 'Complete' OR COALESCE(updated_at, tanggal_input) >= datetime('now', '-7 days'))
            AND (tujuan_divisi IN (${divisi.map(() => '?').join(',')})${pantau ? " OR prioritas IN ('Tinggi','Darurat')" : ''}) ${order} LIMIT 200`,
    args: divisi
  });
  return res.rows.map((r) => ({
    id: Number(r.id),
    tanggalInput: String(r.tanggal_input ?? ''),
    petugas: String(r.petugas ?? ''),
    divisiAsal: String(r.divisi_asal ?? ''),
    lokasiItem: String(r.lokasi_item ?? ''),
    kategori: String(r.kategori ?? ''),
    deskripsi: String(r.deskripsi ?? ''),
    prioritas: String(r.prioritas ?? ''),
    tujuanDivisi: String(r.tujuan_divisi ?? ''),
    targetDeadline: r.target_deadline == null ? null : String(r.target_deadline),
    catatan: r.catatan == null ? null : String(r.catatan),
    buktiFotoUrl: r.bukti_foto_url == null ? null : String(r.bukti_foto_url),
    pic: r.pic == null ? null : String(r.pic),
    completedBy: r.completed_by == null ? null : String(r.completed_by),
    status: String(r.status ?? ''),
    nominal: r.nominal == null ? null : Number(r.nominal),
    refTiket: r.ref_tiket == null ? null : String(r.ref_tiket),
    diubah: String(r.diubah ?? '')
  }));
}

/**
 * Ubah status WO — HANYA staf divisi tujuan WO tsb. Owner/pengawas read-only
 * (mereka melihat via logbook). Saat status → In Progress, PIC otomatis diisi
 * nama staf yang mengambil; saat → Complete, completed_by diisi (dan dikosongkan
 * lagi kalau pekerjaan dibuka ulang). Return false kalau WO tidak ditemukan /
 * bukan wewenang divisi ini.
 */
export async function updateWoStatus(id: number, status: string, role: Role, userName: string): Promise<boolean> {
  if (!(TASK_STATUS as readonly string[]).includes(status)) throw new Error(`Status tidak valid: "${status}".`);
  const divisi = joblistDivisi(role);
  if (!divisi.length) throw new Error('Role ini tidak punya joblist.');
  const res = await turso().execute({
    sql: `UPDATE work_orders
          SET status = ?,
              pic = CASE WHEN ? = 'In Progress' THEN ? ELSE pic END,
              completed_by = CASE WHEN ? = 'Complete' THEN ? ELSE NULL END,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tujuan_divisi IN (${divisi.map(() => '?').join(',')})`,
    args: [status, status, userName, status, userName, id, ...divisi]
  });
  if (res.rowsAffected === 0) return false;

  // WO Maintenance yang menyangkut kamar: Complete melepas status Maintenance, dibuka ulang memasangnya lagi.
  // Status WO sudah tersimpan, jadi kegagalan di sini hanya dicatat (halaman Status Kamar bisa memperbaiki manual).
  try {
    await pastikanSkema();
    const wo = (await turso().execute({ sql: 'SELECT no_kamar, tujuan_divisi FROM work_orders WHERE id = ?', args: [id] })).rows[0];
    if (wo?.no_kamar) {
      await sinkronMaintenanceWo({ id, noKamar: String(wo.no_kamar), tujuanDivisi: String(wo.tujuan_divisi), status, oleh: userName });
    }
  } catch (e) {
    console.error('[joblist] gagal selaraskan status Maintenance kamar:', e instanceof Error ? e.message : e);
  }
  return true;
}
