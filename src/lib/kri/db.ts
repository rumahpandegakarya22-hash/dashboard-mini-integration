import type { Client } from '@libsql/client';
import { hitungKri, urutkanKri, type AturanKri, type HasilKri } from './hitung';
import type { AturanKriInput } from './skema';

export class GalatKri extends Error {}

const jadiAturan = (r: Record<string, unknown>): AturanKri => ({
  id: Number(r.id),
  nama: String(r.nama),
  fasilitas: String(r.fasilitas),
  jenisPerawatan: r.jenis_perawatan ? String(r.jenis_perawatan) : null,
  intervalHari: Number(r.interval_hari),
  akanDatangHari: Number(r.akan_datang_hari),
  tanggalAwal: String(r.tanggal_awal),
  aktif: Number(r.aktif) === 1,
});

export async function bacaAturan(db: Client): Promise<AturanKri[]> {
  const rs = await db.execute('SELECT * FROM kri_aturan ORDER BY lower(nama)');
  return rs.rows.map(jadiAturan);
}

export interface FasilitasKri {
  id: number;
  nama: string;
  aktif: boolean;
}

export async function bacaFasilitas(db: Client): Promise<FasilitasKri[]> {
  const rs = await db.execute('SELECT id, nama, aktif FROM kri_fasilitas ORDER BY nama COLLATE NOCASE');
  return rs.rows.map((r) => ({ id: Number(r.id), nama: String(r.nama), aktif: Number(r.aktif) === 1 }));
}

/** Nama tidak bisa diubah setelah dibuat: tiket dan aturan mencocokkan lewat nama. */
export async function tambahFasilitas(db: Client, nama: string, oleh: string): Promise<number> {
  const n = nama.trim();
  if (!n) throw new GalatKri('Nama fasilitas wajib diisi.');
  if (n.length > 80) throw new GalatKri('Nama fasilitas maksimal 80 karakter.');
  const ada = await db.execute({ sql: 'SELECT aktif FROM kri_fasilitas WHERE lower(nama) = lower(?)', args: [n] });
  if (ada.rows[0]) throw new GalatKri(Number(ada.rows[0].aktif) === 1 ? `Fasilitas "${n}" sudah ada.` : `Fasilitas "${n}" sudah ada tetapi nonaktif. Aktifkan kembali.`);
  const rs = await db.execute({ sql: 'INSERT INTO kri_fasilitas (nama, dibuat_oleh) VALUES (?, ?)', args: [n, oleh] });
  return Number(rs.lastInsertRowid);
}

export async function aturFasilitas(db: Client, id: number, aktif: boolean): Promise<void> {
  const f = (await db.execute({ sql: 'SELECT nama FROM kri_fasilitas WHERE id = ?', args: [id] })).rows[0];
  if (!f) throw new GalatKri('Fasilitas tidak ditemukan.');
  if (!aktif) {
    const pakai = await db.execute({ sql: 'SELECT nama FROM kri_aturan WHERE aktif = 1 AND lower(trim(fasilitas)) = lower(?)', args: [String(f.nama)] });
    if (pakai.rows.length) throw new GalatKri(`Fasilitas "${f.nama}" masih dipakai aturan aktif: ${pakai.rows.map((r) => r.nama).join(', ')}. Nonaktifkan aturannya dulu.`);
  }
  await db.execute({ sql: 'UPDATE kri_fasilitas SET aktif = ? WHERE id = ?', args: [aktif ? 1 : 0, id] });
}

export async function simpanAturan(db: Client, a: AturanKriInput, oleh: string): Promise<number> {
  const f = (await db.execute({ sql: 'SELECT nama, aktif FROM kri_fasilitas WHERE lower(nama) = lower(?)', args: [a.fasilitas.trim()] })).rows[0];
  if (a.aktif && (!f || Number(f.aktif) !== 1)) throw new GalatKri(`Fasilitas "${a.fasilitas}" belum ada di daftar fasilitas KRI atau nonaktif. Tambahkan atau aktifkan dulu.`);
  a = { ...a, fasilitas: f ? String(f.nama) : a.fasilitas };
  try {
    if (a.id == null) {
      const rs = await db.execute({
        sql: `INSERT INTO kri_aturan (nama, fasilitas, jenis_perawatan, interval_hari, akan_datang_hari, tanggal_awal, aktif, dibuat_oleh)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [a.nama, a.fasilitas, a.jenisPerawatan, a.intervalHari, a.akanDatangHari, a.tanggalAwal, a.aktif ? 1 : 0, oleh],
      });
      return Number(rs.lastInsertRowid);
    }
    const rs = await db.execute({
      sql: `UPDATE kri_aturan SET nama = ?, fasilitas = ?, jenis_perawatan = ?, interval_hari = ?, akan_datang_hari = ?, tanggal_awal = ?, aktif = ?
            WHERE id = ?`,
      args: [a.nama, a.fasilitas, a.jenisPerawatan, a.intervalHari, a.akanDatangHari, a.tanggalAwal, a.aktif ? 1 : 0, a.id],
    });
    if (rs.rowsAffected === 0) throw new GalatKri('Aturan tidak ditemukan.');
    return a.id;
  } catch (e) {
    if (e instanceof GalatKri) throw e;
    if (/UNIQUE/i.test(String((e as Error).message))) throw new GalatKri(`Nama aturan "${a.nama}" sudah dipakai.`);
    throw e;
  }
}

/** Hanya aturan aktif, sudah diurutkan: lewat, akan datang, aman. */
export async function bacaKri(db: Client, hariIni: string): Promise<HasilKri[]> {
  const [aturan, tiket] = await Promise.all([
    db.execute('SELECT * FROM kri_aturan WHERE aktif = 1'),
    // sumber_laporan = fasilitas, lokasi_item = jenis perawatan (pemetaan kolom tertukar di handlers/maintenance.ts).
    db.execute({
      sql: `SELECT lower(trim(sumber_laporan)) AS fasilitas, lower(trim(lokasi_item)) AS jenis, substr(tanggal_selesai, 1, 10) AS selesai
            FROM maintenance_pm
            WHERE status = 'Selesai' AND tanggal_selesai IS NOT NULL AND substr(tanggal_selesai, 1, 10) <= ?`,
      args: [hariIni],
    }),
  ]);
  const baris = tiket.rows.map((r) => ({ fasilitas: String(r.fasilitas ?? ''), jenis: String(r.jenis ?? ''), selesai: String(r.selesai) }));
  const hasil = aturan.rows.map(jadiAturan).map((a) => {
    const f = a.fasilitas.trim().toLowerCase();
    const j = a.jenisPerawatan?.trim().toLowerCase() ?? null;
    const cocok = baris.filter((b) => b.fasilitas === f && (j === null || b.jenis === j)).map((b) => b.selesai);
    return hitungKri(a, cocok, hariIni);
  });
  return urutkanKri(hasil);
}

/** Pilihan Fasilitas/Item: fasilitas aktif dari daftar KRI. */
export async function fasilitasKri(db: Client): Promise<string[]> {
  const rs = await db.execute('SELECT nama FROM kri_fasilitas WHERE aktif = 1 ORDER BY nama COLLATE NOCASE');
  return rs.rows.map((r) => String(r.nama));
}
