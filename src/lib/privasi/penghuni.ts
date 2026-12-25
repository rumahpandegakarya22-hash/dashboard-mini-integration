import type { Client } from '@libsql/client';

/** Retensi data penghuni setelah keluar. Ubah di sini bila kebijakan berubah. */
export const RETENSI_TAHUN = 3;

const LABEL = (id: string) => `Penghuni ${id}`;

/**
 * Tabel yang memuat identitas penghuni, diperlakukan sama: kolom pribadi dikosongkan,
 * kolom nama diganti label netral. Baris keuangan (invoice, payment, jurnal) tetap ada
 * karena wajib disimpan untuk pembukuan; hanya identitasnya yang dilepas.
 */
const TABEL_ANONIM: { tabel: string; kunci: string; nama?: string; kosongkan: string[] }[] = [
  { tabel: 'occupancy_history', kunci: 'id_penghuni', nama: 'nama', kosongkan: ['tempat_lahir', 'tanggal_lahir'] },
  { tabel: 'booking', kunci: 'id_penghuni', nama: 'nama_penyewa', kosongkan: ['no_hp', 'catatan', 'nopol', 'nama_kendaraan', 'tempat_lahir', 'tanggal_lahir'] },
  { tabel: 'invoice_sewa', kunci: 'id_penghuni', nama: 'nama', kosongkan: ['email'] },
  { tabel: 'invoice_dp', kunci: 'id_penghuni', nama: 'nama', kosongkan: ['email'] },
  { tabel: 'feedback', kunci: 'id_penghuni', nama: 'nama', kosongkan: [] }
];

async function adaTabel(db: Client, tabel: string): Promise<boolean> {
  return (await db.execute({ sql: "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", args: [tabel] })).rows.length > 0;
}

/** Semua baris berkolom id_penghuni = id, dari setiap tabel yang punya kolom itu. */
export async function eksporPenghuni(db: Client, id: string): Promise<Record<string, unknown[]>> {
  const hasil: Record<string, unknown[]> = {};
  const tabel = (await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).rows.map((r) => String(r.name));
  for (const t of tabel) {
    const kolom = (await db.execute(`PRAGMA table_info("${t}")`)).rows.map((r) => String(r.name));
    if (!kolom.includes('id_penghuni')) continue;
    const baris = (await db.execute({ sql: `SELECT * FROM "${t}" WHERE id_penghuni = ?`, args: [id] })).rows;
    if (baris.length) hasil[t] = baris.map((r) => ({ ...r }));
  }
  return hasil;
}

type HasilAnonim = { diubah: Record<string, number>; berkas: string[] };

/**
 * Melepas identitas penghuni yang SUDAH keluar. Menolak penghuni yang masih aktif.
 * Mengembalikan tautan berkas (KTP dll) yang harus dihapus manual dari Drive.
 */
export async function anonimkanPenghuni(db: Client, id: string, oleh: string): Promise<HasilAnonim> {
  const oh = (await db.execute({ sql: 'SELECT status, tanggal_selesasi FROM occupancy_history WHERE id_penghuni = ?', args: [id] })).rows[0];
  if (!oh) throw new Error(`Penghuni ${id} tidak ditemukan.`);
  const aktif = (await db.execute({ sql: 'SELECT 1 FROM active_tenant WHERE id_penghuni = ?', args: [id] })).rows.length > 0;
  if (aktif || String(oh.status ?? '').toLowerCase() !== 'check-out') {
    throw new Error(`Penghuni ${id} belum check-out. Anonimkan hanya setelah keluar.`);
  }

  const berkas = (await db.execute({ sql: 'SELECT link_identitas FROM active_tenant WHERE id_penghuni = ? AND link_identitas IS NOT NULL', args: [id] })).rows.map((r) => String(r.link_identitas));
  const diubah: Record<string, number> = {};
  const stmts = [];
  const tabelAda: typeof TABEL_ANONIM = [];
  for (const t of TABEL_ANONIM) if (await adaTabel(db, t.tabel)) tabelAda.push(t);

  for (const t of tabelAda) {
    const set = [...(t.nama ? [`${t.nama} = ?`] : []), ...t.kosongkan.map((k) => `${k} = NULL`)];
    if (!set.length) continue;
    stmts.push({ sql: `UPDATE ${t.tabel} SET ${set.join(', ')} WHERE ${t.kunci} = ?`, args: [...(t.nama ? [LABEL(id)] : []), id] });
  }
  stmts.push({ sql: 'INSERT INTO log_hak_data (id_penghuni, tindakan, oleh) VALUES (?, ?, ?)', args: [id, 'anonimkan', oleh] });
  const res = await db.batch(stmts, 'write');
  tabelAda.forEach((t, i) => (diubah[t.tabel] = res[i].rowsAffected));
  return { diubah, berkas };
}

/** Penghuni yang keluar lebih dari RETENSI_TAHUN lalu dan belum dianonimkan. */
export async function penghuniKedaluwarsa(db: Client, sekarang = new Date()): Promise<string[]> {
  const batas = new Date(sekarang);
  batas.setFullYear(batas.getFullYear() - RETENSI_TAHUN);
  const rows = (
    await db.execute({
      sql: `SELECT id_penghuni FROM occupancy_history
            WHERE lower(status) = 'check-out' AND tanggal_selesasi IS NOT NULL AND tanggal_selesasi < ?
              AND nama NOT LIKE 'Penghuni %'
            ORDER BY tanggal_selesasi`,
      args: [batas.toISOString().slice(0, 10)]
    })
  ).rows;
  return rows.map((r) => String(r.id_penghuni));
}
