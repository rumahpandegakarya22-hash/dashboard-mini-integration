import type { Client } from '@libsql/client';
import { normalisasiStatus, STATUS_TERBUKA, type StatusPengaduan } from './core/complain';
import { kategoriLaporan, teksKategori } from './kategori-pengaduan';
import type { FeedbackMentah } from './laporan-bulanan/builders/admin';

// kode_samaran sengaja tidak pernah di-SELECT: pengelola tidak boleh bisa mengaitkan masukan antar-pengirim.

export interface MasukanAnonim {
  id: string;
  tipe: string;
  kategori: string;
  judul: string;
  isi: string;
  status: StatusPengaduan;
  dilaporkan: string; // 'YYYY-MM'
  tanggapan: string;
  ditanggapiOleh: string | null;
  ditanggapiPada: string | null;
}

export async function daftarMasukanAnonim(db: Client, semua: boolean): Promise<MasukanAnonim[]> {
  const res = await db.execute({
    sql: `SELECT id, jenis, category, kelompok, subkategori, kategori_lainnya, judul, isi, periode,
                 status, response_note, responded_by, responded_at
          FROM tr_masukan_anonim
          ${semua ? '' : `WHERE status IN (${STATUS_TERBUKA.map(() => '?').join(', ')})`}
          ORDER BY periode DESC, id DESC
          LIMIT 50`,
    args: semua ? [] : STATUS_TERBUKA
  });
  return res.rows.map((r) => ({
    id: String(r.id),
    tipe: String(r.jenis),
    kategori: teksKategori(r as unknown as Parameters<typeof teksKategori>[0]),
    judul: String(r.judul),
    isi: String(r.isi),
    status: normalisasiStatus(String(r.status)),
    dilaporkan: String(r.periode),
    tanggapan: r.response_note ? String(r.response_note) : '',
    ditanggapiOleh: r.responded_by ? String(r.responded_by) : null,
    ditanggapiPada: r.responded_at ? String(r.responded_at).slice(0, 10) : null
  }));
}

/** false = id tidak ada atau barisnya sudah Dibatalkan. */
export async function tanggapiMasukanAnonim(
  db: Client,
  p: { id: string; status: string; tanggapan: string; oleh: string }
): Promise<boolean> {
  // Syarat status ada di dalam UPDATE supaya pembatalan oleh penghuni di saat bersamaan tidak tertimpa.
  const res = await db.execute({
    sql: `UPDATE tr_masukan_anonim
          SET status = ?, response_note = ?, responded_by = ?, responded_at = ?
          WHERE id = ? AND status <> 'Dibatalkan'`,
    args: [
      p.status,
      p.tanggapan || null,
      p.tanggapan ? p.oleh : null,
      p.tanggapan ? new Date().toISOString() : null,
      p.id
    ]
  });
  return res.rowsAffected > 0;
}

// Kode bisa ter-deploy sebelum migrasi 013 dijalankan.
const tabelBelumAda = (e: unknown) => e instanceof Error && e.message.includes('no such table: tr_masukan_anonim');

export async function komplainAnonimUntukLaporan(
  db: Client,
  bulan: { dari: string; sampai: string }
): Promise<FeedbackMentah[]> {
  try {
    const res = await db.execute({
      sql: `SELECT periode, category, kelompok, subkategori, kategori_lainnya, isi, status FROM tr_masukan_anonim
            WHERE jenis = 'Komplain' AND periode BETWEEN ? AND ? ORDER BY periode, id`,
      args: [bulan.dari.slice(0, 7), bulan.sampai.slice(0, 7)]
    });
    return res.rows.map((r) => ({
      tanggal: String(r.periode),
      kamar: '-',
      ...kategoriLaporan(r),
      deskripsi: String(r.isi),
      status: String(r.status),
      tanpaTanggal: true
    }));
  } catch (e) {
    if (tabelBelumAda(e)) return [];
    throw e;
  }
}

export async function hitungKomplainAnonimTerbuka(db: Client): Promise<number> {
  try {
    const res = await db.execute(
      "SELECT COUNT(*) AS n FROM tr_masukan_anonim WHERE jenis = 'Komplain' AND status NOT IN ('Selesai','Dibatalkan')"
    );
    return Number(res.rows[0]?.n ?? 0);
  } catch (e) {
    if (tabelBelumAda(e)) return 0;
    throw e;
  }
}
