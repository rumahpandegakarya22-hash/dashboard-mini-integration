import type { Client } from '@libsql/client';
import { KONTRAK } from './sumber';
import { periksaKontrak } from './kontrak';
import { muatDim } from './dim';
import { muatSegmen } from './segmen';
import { muatHarga } from './harga';
import { muatFunnel } from './funnel';
import { muatAgregat } from './agregat';
import { muatKeuangan, muatMaintenance, muatOkupansi, muatSewa } from './fakta';

export type KonteksEtl = { src: Client; bi: Client; sumberId: number; locationKey: number; hariIni: string; runId: number };
export type Langkah = { id: string; judul: string; tabel: string[]; jalan(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> };
export type HasilLangkah = { id: string; status: 'ok' | 'gagal' | 'berhenti'; masuk: number; gagal: number; pesan?: string; berikut: string | null };

export class EtlSibuk extends Error {
  constructor() { super('Pembaruan data sedang berjalan.'); }
}

export const LANGKAH: Langkah[] = [
  { id: 'dim', judul: 'Dimensi (tanggal, kamar, penghuni, akun)', tabel: ['kamar', 'kamar_maintenance', 'booking', 'occupancy_history', 'akt_akun', 'tr_pendaftaran'], jalan: async (k) => { const d = await muatDim(k); const s = await muatSegmen(k); return { masuk: d.masuk + s.masuk, gagal: d.gagal + s.gagal }; } },
  { id: 'harga', judul: 'Riwayat harga kamar', tabel: ['kamar_harga_log', 'kamar', 'invoice_sewa', 'booking'], jalan: muatHarga },
  { id: 'okupansi', judul: 'Okupansi harian', tabel: ['occupancy_history', 'kamar', 'kamar_maintenance'], jalan: muatOkupansi },
  { id: 'sewa', judul: 'Sewa dan tagihan', tabel: ['akt_tagihan', 'occupancy_history'], jalan: muatSewa },
  { id: 'keuangan', judul: 'Pembayaran dan beban', tabel: ['akt_alokasi', 'akt_transaksi', 'akt_jadwal_cicilan', 'akt_tagihan', 'akt_jurnal', 'akt_akun'], jalan: muatKeuangan },
  { id: 'maintenance', judul: 'Perawatan', tabel: ['maintenance_cm', 'maintenance_pm'], jalan: muatMaintenance },
  { id: 'funnel', judul: 'Funnel calon penyewa', tabel: ['leads', 'survey', 'booking', 'waiting_list', 'kamar'], jalan: muatFunnel },
  { id: 'agregat', judul: 'Agregat bulanan', tabel: [], jalan: muatAgregat }
];

export async function jalankanLangkah(id: string, o: { src: Client; bi: Client; sumberId: number; hariIni: string }): Promise<HasilLangkah> {
  const idx = LANGKAH.findIndex((l) => l.id === id);
  if (idx < 0) throw new Error(`Langkah tidak dikenal: ${id}`);
  const langkah = LANGKAH[idx];
  const sumber = (await o.bi.execute({ sql: 'SELECT location_key FROM etl_source WHERE id = ? AND aktif = 1', args: [o.sumberId] })).rows[0];
  if (!sumber) throw new Error(`Sumber ETL ${o.sumberId} tidak ada atau nonaktif.`);

  // Satu pernyataan: tidak ada celah antara memeriksa langkah yang berjalan dan mencatat langkah baru.
  const run = await o.bi.execute({
    sql: "INSERT INTO etl_run (sumber_id, langkah) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM etl_run WHERE status = 'jalan')",
    args: [o.sumberId, id]
  });
  if (!run.rowsAffected) throw new EtlSibuk();
  const runId = Number(run.lastInsertRowid);
  const tutup = (status: 'ok' | 'gagal' | 'berhenti', masuk: number, gagal: number, pesan: string | null) =>
    o.bi.execute({
      sql: "UPDATE etl_run SET status = ?, masuk = ?, gagal = ?, pesan = ?, selesai = CURRENT_TIMESTAMP WHERE id = ?",
      args: [status, masuk, gagal, pesan, runId]
    });

  try {
    const hilang = await periksaKontrak(o.src, Object.fromEntries(langkah.tabel.map((t) => [t, KONTRAK[t]])));
    if (Object.keys(hilang).length) {
      const detail = Object.entries(hilang).map(([t, k]) => `${t}: ${k.join(', ')}`).join('; ');
      await o.bi.execute({ sql: 'INSERT INTO dq_check (etl_run_id, nama, lulus, detail) VALUES (?, ?, 0, ?)', args: [runId, 'kontrak sumber', detail] });
      const pesan = `Skema sumber berubah, langkah dihentikan: ${detail}`;
      await tutup('berhenti', 0, 0, pesan);
      return { id, status: 'berhenti', masuk: 0, gagal: 0, pesan, berikut: null };
    }
    const r = await langkah.jalan({ src: o.src, bi: o.bi, sumberId: o.sumberId, locationKey: Number(sumber.location_key), hariIni: o.hariIni, runId });
    await tutup('ok', r.masuk, r.gagal, null);
    return { id, status: 'ok', masuk: r.masuk, gagal: r.gagal, berikut: LANGKAH[idx + 1]?.id ?? null };
  } catch (e) {
    const pesan = e instanceof Error ? e.message : String(e);
    await tutup('gagal', 0, 0, pesan);
    return { id, status: 'gagal', masuk: 0, gagal: 0, pesan, berikut: null };
  }
}
