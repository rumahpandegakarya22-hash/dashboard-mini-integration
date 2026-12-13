/* Pemindahan berkas unggahan lama dari Drive ke R2 (dipakai scripts/pindah-berkas.ts).
   Berkas di Drive tidak diubah dan tidak dihapus. ID tujuan diturunkan dari fileId Drive, jadi aman diulang. */
import { createHash } from 'node:crypto';
import type { Client } from '@libsql/client';
import { ambilBerkas, simpanBerkas } from './core/berkas';

const MIME_AMAN = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

/* Hanya berkas yang berhubungan dengan unggahan. Dokumen pengelola (SOP, panduan, laporan) tetap di Drive.
   tr_payment_proof dan tr_complain_photo belum dipindah: Teman Rara menampilkannya dan belum bisa membaca R2. */
const SUMBER = [
  { tabel: 'dokumen', kunci: 'id_dokumen', kolom: 'link_drive', jenis: 'pembayaran-sewa', syarat: "judul LIKE 'Bukti Pembayaran Sewa%'" },
  { tabel: 'dokumen', kunci: 'id_dokumen', kolom: 'link_drive', jenis: 'pembayaran-dp', syarat: "judul LIKE 'Bukti Pembayaran DP%'" },
  { tabel: 'dokumen', kunci: 'id_dokumen', kolom: 'link_drive', jenis: 'nota', syarat: "judul LIKE 'Nota%'" },
  { tabel: 'active_tenant', kunci: 'id_penghuni', kolom: 'link_identitas', jenis: 'penghuni' },
  { tabel: 'tr_pendaftaran', kunci: 'rowid', kolom: 'url_identitas', jenis: 'penghuni' },
  { tabel: 'tr_pendaftaran', kunci: 'rowid', kolom: 'url_bukti_dp', jenis: 'pembayaran-dp' }
];

export function fileIdDrive(link: string): string | null {
  const m =
    link.match(/^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([A-Za-z0-9_-]{10,120})/) ??
    link.match(/^\/api\/berkas\/(?!r2_)([A-Za-z0-9_-]{10,120})$/);
  return m ? m[1] : null;
}

export interface Perubahan { tabel: string; kunci: string; id: string | number; kolom: string; lama: string; baru: string }
export type AmbilDrive = (fileId: string) => Promise<{ isi: Buffer; mime: string }>;

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

/** commit=false: hanya membaca Drive dan menghitung; tidak menulis ke R2 maupun database. */
export async function pindahBerkas(db: Client, ambil: AmbilDrive, commit: boolean) {
  const perubahan: Perubahan[] = [];
  const gagal: { tabel: string; id: string | number; alasan: string }[] = [];
  const berkas = new Map<string, { isi: Buffer; mime: string }>();
  let byte = 0;
  for (const s of SUMBER) {
    let rows;
    try {
      rows = (await db.execute(`SELECT ${s.kunci} AS k, ${s.kolom} AS v FROM ${s.tabel} WHERE ${s.kolom} IS NOT NULL${s.syarat ? ` AND ${s.syarat}` : ''}`)).rows;
    } catch (e) {
      if (/no such table/i.test(String(e))) continue; // instalasi tanpa Teman Rara
      throw e;
    }
    for (const r of rows) {
      const lama = String(r.v);
      const fileId = fileIdDrive(lama);
      if (!fileId) continue;
      const id = r.k as string | number;
      try {
        let f = berkas.get(fileId);
        if (!f) {
          f = await ambil(fileId);
          if (!MIME_AMAN.has(f.mime)) throw new Error(`tipe ${f.mime} dilewati`);
          berkas.set(fileId, f);
          byte += f.isi.length;
        }
        const idBaru = `r2_${s.jenis}_${sha(`drive|${fileId}`).slice(0, 32)}`;
        if (commit) {
          await simpanBerkas(s.jenis, f.isi, f.mime, idBaru);
          const salinan = await ambilBerkas(idBaru);
          if (!salinan || sha(salinan.isi) !== sha(f.isi)) throw new Error('salinan di R2 tidak sama');
        }
        const baru = `${lama.startsWith('/api/berkas/') ? '/api/berkas/' : '/api/ops/berkas/'}${idBaru}`;
        perubahan.push({ tabel: s.tabel, kunci: s.kunci, id, kolom: s.kolom, lama, baru });
      } catch (e) {
        gagal.push({ tabel: s.tabel, id, alasan: e instanceof Error ? e.message.slice(0, 100) : String(e) });
      }
    }
  }
  return { perubahan, gagal, jumlahBerkas: berkas.size, byte };
}

/** Ubah tautan di database; hanya baris yang nilainya masih sama. balik=true membatalkan. */
export async function terapkanTautan(db: Client, perubahan: Perubahan[], balik = false): Promise<number> {
  if (!perubahan.length) return 0;
  const hasil = await db.batch(
    perubahan.map((p) => ({
      sql: `UPDATE ${p.tabel} SET ${p.kolom} = ? WHERE ${p.kunci} = ? AND ${p.kolom} = ?`,
      args: balik ? [p.lama, p.id, p.baru] : [p.baru, p.id, p.lama]
    })),
    'write'
  );
  return hasil.reduce((n, r) => n + r.rowsAffected, 0);
}
