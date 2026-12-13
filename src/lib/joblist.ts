// Joblist work order: WO yang harus dikerjakan divisi user, tampil di home (logbook + papan kartu).
// Alur status: Pending (Masuk) → In Progress (Dikerjakan, PIC otomatis) → Complete (Selesai).
// Ubah status khusus divisi tujuan. Owner mengerjakan WO tujuan 'Owner' dan memantau yang prioritas tinggi.

import type { Client, Row } from '@libsql/client';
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
  diubah: string;
  sisaHari: number | null;
  keputusan: string | null;
  alasan: string | null; // untuk mengurutkan kolom Selesai
}

/** Divisi yang joblist-nya dikerjakan role ini. */
export function joblistDivisi(role: Role): string[] {
  return ROLE_DIVISI[role] ?? [];
}

// Sisa hari ke deadline menurut tanggal WIB; negatif = lewat.
const SISA_HARI = "CAST(julianday(date(target_deadline)) - julianday(date('now', '+7 hours')) AS INTEGER)";

const PILIH = `SELECT id, tanggal_input, petugas, divisi_asal, lokasi_item, kategori, deskripsi,
                       prioritas, tujuan_divisi, target_deadline, catatan, bukti_foto_url, pic, completed_by, status,
                       nominal, ref_tiket, keputusan, alasan_keputusan, COALESCE(updated_at, tanggal_input) AS diubah, ${SISA_HARI} AS sisa_hari
                FROM work_orders`;

/** pantau (Owner): selain tugas sendiri, ikut dari semua divisi yang prioritas Tinggi/Darurat, H-2, atau lewat deadline. */
export async function getJoblist(divisi: string[], pantau = false, db: Client = turso()): Promise<WorkOrderRow[]> {
  if (!divisi.length) return [];
  const order = `ORDER BY CASE status WHEN 'Pending' THEN 0 WHEN 'In Progress' THEN 1 ELSE 2 END,
                          CASE prioritas WHEN 'Darurat' THEN 0 WHEN 'Tinggi' THEN 1 WHEN 'Sedang' THEN 2 ELSE 3 END,
                          COALESCE(target_deadline, '9999') ASC, id DESC`;
  // Pekerjaan selesai hilang dari beranda setelah 7 hari.
  const res = await db.execute({
    sql: `${PILIH} WHERE (status <> 'Complete' OR COALESCE(updated_at, tanggal_input) >= datetime('now', '-7 days'))
            AND (tujuan_divisi IN (${divisi.map(() => '?').join(',')})${pantau ? ` OR prioritas IN ('Tinggi','Darurat') OR ${SISA_HARI} <= 2` : ''}) ${order} LIMIT 200`,
    args: divisi
  });
  return res.rows.map(keBaris);
}

const keBaris = (r: Row): WorkOrderRow => ({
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
    diubah: String(r.diubah ?? ''),
    sisaHari: r.sisa_hari == null ? null : Number(r.sisa_hari),
    keputusan: r.keputusan == null ? null : String(r.keputusan),
    alasan: r.alasan_keputusan == null ? null : String(r.alasan_keputusan)
});

/** Work order yang diajukan divisi ini ke Owner: yang menunggu, plus hasil 7 hari terakhir. */
export async function getPengajuan(divisi: string[], db: Client = turso()): Promise<WorkOrderRow[]> {
  if (!divisi.length) return [];
  const res = await db.execute({
    sql: `${PILIH} WHERE tujuan_divisi = 'Owner' AND divisi_asal IN (${divisi.map(() => '?').join(',')})
            AND (status <> 'Complete' OR COALESCE(updated_at, tanggal_input) >= datetime('now', '-7 days'))
          ORDER BY id DESC LIMIT 20`,
    args: divisi
  });
  return res.rows.map(keBaris);
}

/** Setujui/Tolak oleh Owner. Sekali saja: false kalau bukan WO untuk Owner atau sudah selesai. */
export async function putuskanWo(id: number, keputusan: string, alasan: string, role: Role, userName: string, db: Client = turso()): Promise<boolean> {
  if (role !== 'owner') throw new Error('Hanya Owner yang bisa menyetujui atau menolak.');
  if (keputusan !== 'Disetujui' && keputusan !== 'Ditolak') throw new Error(`Keputusan tidak valid: "${keputusan}".`);
  const isi = alasan.trim().slice(0, 500);
  if (keputusan === 'Ditolak' && !isi) throw new Error('Alasan penolakan wajib diisi.');
  const res = await db.execute({
    sql: `UPDATE work_orders SET status = 'Complete', keputusan = ?, alasan_keputusan = ?, completed_by = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND tujuan_divisi = 'Owner' AND status <> 'Complete'`,
    args: [keputusan, isi || null, userName, id]
  });
  return res.rowsAffected > 0;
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
          WHERE id = ? AND tujuan_divisi IN (${divisi.map(() => '?').join(',')})
            AND (tujuan_divisi <> 'Owner' OR (keputusan IS NULL AND ? <> 'Complete'))`,
    args: [status, status, userName, status, userName, id, ...divisi, status]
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
