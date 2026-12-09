/* Pengingat KRI ke Telegram. Pola sama dengan lib/pengingat/telegram.ts: klaim baris log dulu, baru kirim. */
import type { Client } from '@libsql/client';
import { fmtTanggal } from '../format-tanggal';
import { bacaKri } from './db';
import { putaranLewat, type HasilKri } from './hitung';

const BATAS_TELEGRAM = 4096;
const escapeHtml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const JUDUL = { lewat: 'Lewat', akan_datang: 'Akan datang' } as const;

/** `hasil` harus sudah berurutan: lewat dulu, lalu akan datang. */
export function susunPesanKri(hasil: HasilKri[], tautan: string): { teks: string; isi: HasilKri[] }[] {
  const kepala = `🛠 <b>Risiko perawatan</b>\nRincian: ${escapeHtml(tautan)}`;
  const pecahan: { teks: string; isi: HasilKri[] }[] = [];
  for (const h of hasil) {
    if (h.status === 'aman') continue;
    const judul = `\n\n<b>${JUDUL[h.status]}</b>`;
    const waktu = h.sisaHari < 0 ? `lewat ${-h.sisaHari} hari` : h.sisaHari === 0 ? 'hari ini' : `${h.sisaHari} hari lagi`;
    const jenis = h.aturan.jenisPerawatan ? ` · ${escapeHtml(h.aturan.jenisPerawatan)}` : '';
    const baris =
      `\n• ${escapeHtml(h.aturan.nama.slice(0, 100))} — ${escapeHtml(h.aturan.fasilitas.slice(0, 100))}${jenis}` +
      `\n  Terakhir ${fmtTanggal(h.terakhir)} · jatuh tempo ${fmtTanggal(h.jatuhTempo)} · ${waktu}`;
    const akhir = pecahan.at(-1);
    const tambahan = (akhir?.isi.at(-1)?.status === h.status ? '' : judul) + baris;
    if (akhir && akhir.teks.length + tambahan.length <= BATAS_TELEGRAM) {
      akhir.teks += tambahan;
      akhir.isi.push(h);
    } else {
      pecahan.push({ teks: kepala + judul + baris, isi: [h] });
    }
  }
  return pecahan;
}

const kunci = (h: HasilKri) => [h.aturan.id, h.jatuhTempo, h.status, h.status === 'lewat' ? putaranLewat(h.sisaHari) : 0];

export async function jalankanPengingatKri(
  db: Client,
  kirim: (teks: string) => Promise<void>,
  hariIni: string,
  tautan: string
): Promise<{ terkirim: number }> {
  const perlu = (await bacaKri(db, hariIni)).filter((h) => h.status !== 'aman');
  if (!perlu.length) return { terkirim: 0 };

  // Klaim dulu baru kirim: proses yang bersamaan tidak mendapat baris yang sama.
  const klaim = await db.batch(
    perlu.map((h) => ({
      sql: `INSERT INTO kri_pengingat_log (aturan_id, jatuh_tempo, tahap, putaran) VALUES (?, ?, ?, ?)
            ON CONFLICT DO NOTHING RETURNING aturan_id`,
      args: kunci(h) as (string | number)[],
    })),
    'write'
  );
  const pecahan = susunPesanKri(perlu.filter((_, i) => klaim[i].rows.length > 0), tautan);

  let terkirim = 0;
  for (const [i, p] of pecahan.entries()) {
    try {
      await kirim(p.teks);
    } catch (e) {
      // Lepas klaim yang belum terkirim supaya proses berikutnya mencoba lagi.
      await db.batch(
        pecahan.slice(i).flatMap((sisa) => sisa.isi).map((h) => ({
          sql: 'DELETE FROM kri_pengingat_log WHERE aturan_id = ? AND jatuh_tempo = ? AND tahap = ? AND putaran = ?',
          args: kunci(h) as (string | number)[],
        })),
        'write'
      );
      throw e;
    }
    terkirim += p.isi.length;
  }
  return { terkirim };
}
