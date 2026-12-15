import type { Client } from '@libsql/client';
import { jenisDariId } from '../url-berkas';

export const DIVISI_NOTA = ['Admin', 'Cleaning', 'Finance', 'Inspeksi', 'Maintenance', 'Marketing', 'Sales', 'Operasional'] as const;

/** Nomor nota berikutnya: NOTA-YYMM-Divisi-NNN, urutan diambil dari id_dokumen terakhir. */
export async function nomorNota(db: Pick<Client, 'execute'>, tanggal: string, divisi: string): Promise<string> {
  if (!(DIVISI_NOTA as readonly string[]).includes(divisi)) throw new Error('Divisi pengeluar biaya tidak dikenal.');
  const awalan = `NOTA-${tanggal.slice(2, 4)}${tanggal.slice(5, 7)}-${divisi}`;
  const r = await db.execute({ sql: 'SELECT id_dokumen FROM dokumen WHERE id_dokumen LIKE ? ORDER BY id_dokumen DESC LIMIT 1', args: [`${awalan}-%`] });
  const terakhir = parseInt(String(r.rows[0]?.id_dokumen ?? '').slice(-3), 10) || 0;
  return `${awalan}-${String(terakhir + 1).padStart(3, '0')}`;
}

export const tautanLampiran = (fileId: string): string =>
  jenisDariId(fileId) ? `/api/ops/berkas/${fileId}` : `https://drive.google.com/file/d/${fileId}/view`;

/** Simpan lampiran ke tabel dokumen dengan nomor nota. Dua input bersamaan bisa bentrok di PRIMARY KEY, jadi nomor dihitung ulang. */
export async function arsipNota(db: Pick<Client, 'execute'>, p: { tanggal: string; divisi: string; lampiranId: string; keterangan: string }): Promise<string> {
  for (let i = 0; ; i++) {
    const nomor = await nomorNota(db, p.tanggal, p.divisi);
    try {
      await db.execute({
        sql: 'INSERT INTO dokumen (id_dokumen, judul, role, link_drive) VALUES (?, ?, ?, ?)',
        args: [nomor, `Nota Pengeluaran — ${p.keterangan}`.slice(0, 120), 'Admin', tautanLampiran(p.lampiranId)]
      });
      return nomor;
    } catch (e) {
      if (i >= 2) throw e;
    }
  }
}
