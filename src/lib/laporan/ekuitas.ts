/* Laporan Perubahan Ekuitas dari buku baru. */
import { turso } from '../core/turso';
import { buildLabaRugi, buildNeraca, type LaporanTable } from './generator';

const sehariSebelum = (tgl: string) => new Date(Date.parse(`${tgl}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const totalEkuitas = async (sampai: string) =>
  (await buildNeraca(sampai)).sisi.kanan.find((b) => b.label === 'Total Ekuitas')?.nilai ?? 0;

export async function buildPerubahanEkuitas(dari: string, sampai: string): Promise<LaporanTable> {
  const r = await turso().execute({
    sql: `SELECT a.kode, SUM(j.kredit - j.debit) AS n FROM akt_jurnal j
          JOIN akt_transaksi t ON t.id = j.transaksi_id JOIN akt_akun a ON a.kode = j.akun_kode
          WHERE a.kelompok = 'Ekuitas' AND t.tanggal BETWEEN ? AND ? GROUP BY a.kode`,
    args: [dari, sampai]
  });
  const gerak = (pilih: (kode: number) => boolean) => r.rows.filter((x) => pilih(Number(x.kode))).reduce((s, x) => s + Number(x.n), 0);
  const awal = await totalEkuitas(sehariSebelum(dari));
  const modal = gerak((k) => k === 3001 || k === 3002);
  const prive = gerak((k) => k === 3003);
  // Laba ditahan (mis. nilai awal stok) dan akun ekuitas tambahan.
  const lain = gerak((k) => k !== 3001 && k !== 3002 && k !== 3003);
  const laba = (await buildLabaRugi(dari, sampai)).baris.find((b) => b.label === 'LABA BERSIH')?.nilai ?? 0;
  return {
    judul: 'Laporan Perubahan Ekuitas',
    baris: [
      { label: 'Ekuitas awal', nilai: awal, bold: true },
      { label: 'Tambahan modal', nilai: modal },
      { label: 'Laba bersih', nilai: laba },
      { label: 'Prive', nilai: prive },
      ...(lain ? [{ label: 'Penyesuaian saldo laba ditahan', nilai: lain }] : []),
      { label: 'Ekuitas akhir', nilai: awal + modal + laba + prive + lain, bold: true }
    ]
  };
}
