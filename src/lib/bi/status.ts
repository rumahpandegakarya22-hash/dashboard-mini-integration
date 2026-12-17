import type { Client } from '@libsql/client';
import { LANGKAH } from './etl/jalankan';

export const BATAS_BASI_HARI = 7;

export function statusBasi(terakhir: string | null, hariIni: string): { basi: boolean; hari: number | null } {
  if (!terakhir) return { basi: true, hari: null };
  const hari = Math.max(0, Math.round((Date.parse(`${hariIni}T00:00:00Z`) - Date.parse(`${terakhir.slice(0, 10)}T00:00:00Z`)) / 86_400_000));
  return { basi: hari > BATAS_BASI_HARI, hari };
}

/** Waktu selesai langkah paling lama dari satu putaran lengkap; null bila ada langkah yang belum ok. */
export async function terakhirDiperbarui(bi: Client): Promise<string | null> {
  const r = await bi.execute(`SELECT e.langkah, e.status, e.selesai FROM etl_run e
    WHERE e.id = (SELECT MAX(id) FROM etl_run WHERE langkah = e.langkah)`);
  const ok = r.rows.filter((x) => x.status === 'ok' && x.selesai);
  if (ok.length !== LANGKAH.length || !LANGKAH.every((l) => ok.some((x) => x.langkah === l.id))) return null;
  return ok.map((x) => String(x.selesai)).sort()[0];
}

/** Boleh memulai langkah? Langkah yang tergantung lebih dari 5 menit (fungsi terputus) ditutup sebagai gagal. */
export async function cobaMulai(bi: Client): Promise<boolean> {
  await bi.execute("UPDATE etl_run SET status = 'gagal', pesan = 'terputus', selesai = CURRENT_TIMESTAMP WHERE status = 'jalan' AND mulai <= datetime('now', '-5 minutes')");
  return Number((await bi.execute("SELECT COUNT(*) n FROM etl_run WHERE status = 'jalan'")).rows[0].n) === 0;
}

/** Waktu selesai langkah ok terbaru, walau putaran terakhir tidak lengkap. */
export async function terakhirBerhasil(bi: Client): Promise<string | null> {
  const r = (await bi.execute("SELECT MAX(selesai) t FROM etl_run WHERE status = 'ok'")).rows[0];
  return r?.t ? String(r.t) : null;
}

/** Langkah yang putaran terakhirnya gagal atau berhenti, beserta alasannya. */
export async function langkahBermasalah(bi: Client): Promise<{ langkah: string; pesan: string }[]> {
  const r = await bi.execute(`SELECT e.langkah, e.pesan FROM etl_run e
    WHERE e.id = (SELECT MAX(id) FROM etl_run WHERE langkah = e.langkah) AND e.status IN ('gagal', 'berhenti') ORDER BY e.id`);
  return r.rows.map((x) => ({ langkah: String(x.langkah), pesan: String(x.pesan ?? '') }));
}
