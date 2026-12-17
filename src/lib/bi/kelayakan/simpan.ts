import type { Client } from '@libsql/client';
import { hitungSemua, type HasilKelayakan } from './hitung';
import type { SpekVariabel } from './monte-carlo';
import type { InputKelayakan } from './tipe';

export const ITERASI_MC = 2000;
export const MAKS_SKENARIO = 100;
const TEMPLATE = 'kelayakan';

export interface BerkasSkenario { input: InputKelayakan; spekMc: SpekVariabel[] }

/** Hasil selalu dihitung ulang di sini; klien tidak bisa mengirim hasil. Seed = id supaya angkanya stabil. */
export async function simpanSkenario(
  db: Client,
  p: { id?: number; nama: string; locationKey?: number | null; input: InputKelayakan; spekMc: SpekVariabel[]; oleh: string }
): Promise<{ id: number; versi: number; hasil: HasilKelayakan }> {
  const isi = JSON.stringify({ input: p.input, spekMc: p.spekMc } satisfies BerkasSkenario);
  let id = p.id;
  let versi = 1;
  if (id === undefined) {
    const n = Number((await db.execute({ sql: 'SELECT COUNT(*) n FROM skenario WHERE template = ? AND dihapus_pada IS NULL', args: [TEMPLATE] })).rows[0].n);
    if (n >= MAKS_SKENARIO) throw new Error(`Maksimal ${MAKS_SKENARIO} skenario. Hapus yang tidak dipakai dulu.`);
    const r = await db.execute({
      sql: 'INSERT INTO skenario (template, location_key, nama, input, dibuat_oleh, diubah_oleh) VALUES (?, ?, ?, ?, ?, ?)',
      args: [TEMPLATE, p.locationKey ?? null, p.nama, isi, p.oleh, p.oleh]
    });
    id = Number(r.lastInsertRowid);
  } else {
    const r = await db.execute({
      sql: `UPDATE skenario SET nama = ?, ${p.locationKey === undefined ? '' : 'location_key = ?,'} input = ?, versi = versi + 1, diubah_oleh = ?, diubah_pada = CURRENT_TIMESTAMP
            WHERE id = ? AND template = ? AND dihapus_pada IS NULL`,
      args: [p.nama, ...(p.locationKey === undefined ? [] : [p.locationKey]), isi, p.oleh, id, TEMPLATE]
    });
    if (!r.rowsAffected) throw new Error('Skenario tidak ditemukan.');
    versi = Number((await db.execute({ sql: 'SELECT versi FROM skenario WHERE id = ?', args: [id] })).rows[0].versi);
  }
  const hasil = hitungSemua(p.input, p.spekMc, { iterasi: ITERASI_MC, seed: id });
  await db.execute({ sql: 'INSERT INTO skenario_hasil (skenario_id, versi, hasil) VALUES (?, ?, ?)', args: [id, versi, JSON.stringify(hasil)] });
  return { id, versi, hasil };
}

export interface RingkasanSkenario {
  id: number; nama: string; locationKey: number | null; versi: number; diubahPada: string;
  berkas: BerkasSkenario | null; hasil: HasilKelayakan | null;
}

const urai = <T>(json: unknown): T | null => {
  try { return JSON.parse(String(json)) as T; } catch { return null; }
};

/** locationKey null = semua lokasi. Skenario tanpa lokasi selalu ikut. */
export async function daftarSkenario(db: Client, locationKey: number | null): Promise<RingkasanSkenario[]> {
  const rs = await db.execute({
    sql: `SELECT s.id, s.nama, s.location_key, s.versi, s.diubah_pada, s.input,
            (SELECT h.hasil FROM skenario_hasil h WHERE h.skenario_id = s.id ORDER BY h.versi DESC, h.id DESC LIMIT 1) hasil
          FROM skenario s
          WHERE s.template = ? AND s.dihapus_pada IS NULL AND (? IS NULL OR s.location_key IS NULL OR s.location_key = ?)
          ORDER BY s.diubah_pada DESC, s.id DESC`,
    args: [TEMPLATE, locationKey, locationKey]
  });
  return rs.rows.map((r) => ({
    id: Number(r.id), nama: String(r.nama), locationKey: r.location_key === null ? null : Number(r.location_key),
    versi: Number(r.versi), diubahPada: String(r.diubah_pada), berkas: urai<BerkasSkenario>(r.input), hasil: urai<HasilKelayakan>(r.hasil)
  }));
}

export async function hapusSkenario(db: Client, id: number, oleh: string): Promise<void> {
  const r = await db.execute({
    sql: 'UPDATE skenario SET dihapus_pada = CURRENT_TIMESTAMP, diubah_oleh = ? WHERE id = ? AND template = ? AND dihapus_pada IS NULL',
    args: [oleh, id, TEMPLATE]
  });
  if (!r.rowsAffected) throw new Error('Skenario tidak ditemukan.');
}
