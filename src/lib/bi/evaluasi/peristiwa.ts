import type { Client } from '@libsql/client';

export const JENIS_PERISTIWA = ['renovasi', 'promosi', 'fasilitas', 'musim', 'lainnya'] as const;
export type JenisPeristiwa = (typeof JENIS_PERISTIWA)[number];

const tanggalValid = (t: string) => /^\d{4}-\d{2}-\d{2}$/.test(t) && new Date(`${t}T00:00:00Z`).toISOString().slice(0, 10) === t;

export async function tambahPeristiwa(db: Client, p: { locationKey: number; tanggal: string; jenis: JenisPeristiwa; catatan: string; oleh: string }): Promise<number> {
  const catatan = p.catatan.trim();
  if (!tanggalValid(p.tanggal)) throw new Error('Tanggal tidak valid.');
  if (!JENIS_PERISTIWA.includes(p.jenis)) throw new Error('Jenis peristiwa tidak dikenal.');
  if (catatan.length < 1 || catatan.length > 300) throw new Error('Catatan harus 1–300 karakter.');
  const lok = (await db.execute({ sql: 'SELECT status FROM dim_location WHERE location_key = ?', args: [p.locationKey] })).rows[0];
  if (!lok) throw new Error('Lokasi tidak dikenal.');
  if (lok.status === 'rencana') throw new Error('Lokasi masih rencana, belum ada harga untuk dicatat.');
  const r = await db.execute({ sql: 'INSERT INTO peristiwa_harga (location_key, tanggal, jenis, catatan) VALUES (?, ?, ?, ?)', args: [p.locationKey, p.tanggal, p.jenis, catatan] });
  return Number(r.lastInsertRowid);
}

export async function daftarPeristiwa(db: Client, locationKey: number): Promise<{ id: number; tanggal: string; jenis: string; catatan: string }[]> {
  const rs = await db.execute({ sql: 'SELECT id, tanggal, jenis, catatan FROM peristiwa_harga WHERE location_key = ? ORDER BY tanggal DESC, id DESC', args: [locationKey] });
  return rs.rows.map((r) => ({ id: Number(r.id), tanggal: String(r.tanggal), jenis: String(r.jenis), catatan: String(r.catatan) }));
}

export async function hapusPeristiwa(db: Client, id: number, _oleh: string): Promise<void> {
  const r = await db.execute({ sql: 'DELETE FROM peristiwa_harga WHERE id = ?', args: [id] });
  if (!r.rowsAffected) throw new Error('Peristiwa tidak ditemukan.');
}
