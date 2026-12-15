/* Buku akuntansi baru sebagai sumber laporan. Selama BUKU_BARU kosong, laporan tetap membaca jurnal lama. */
import { turso } from '../core/turso';

export const bukuBaru = (): boolean => process.env.BUKU_BARU === '1';

export interface AkunBaru { kode: number; kelompok: string; kas_bank: number; induk_kode: number | null; arus_kas: string }

/** Baris laporan tempat sebuah akun dijumlah: `grup` dan `kode` memakai sebutan yang dikenal generator.
    Akun yang tidak punya baris sendiri tetap masuk baris "lainnya", jadi total selalu memuat semua akun. */
export function barisLaporan(a: AkunBaru): { kode: number; grup: string; tipe: string } {
  const kode = a.induk_kode ?? a.kode;
  const hasil = (grup: string, kodeLaporan = a.kode, tipe = a.kelompok) => ({ kode: kodeLaporan, grup, tipe });
  if (a.kas_bank) return hasil('Kas & Bank');
  switch (a.kelompok) {
    case 'Aset': {
      const grup: Record<number, string> = {
        1003: 'Piutang Sewa', 1004: 'Perlengkapan', 1005: 'Beban Dibayar Dimuka', 1501: 'Tanah', 1502: 'Bangunan',
        1503: 'Peralatan Operasional', 1504: 'Furniture', 1505: 'Elektronik', 1591: 'Akum Bangunan', 1592: 'Akum Peralatan',
        1593: 'Akum Furniture', 1594: 'Akum Elektronik'
      };
      return hasil(grup[kode] ?? (a.arus_kas === 'Investasi' ? 'Aset Tetap Lain' : 'Aset Lancar Lain'));
    }
    case 'Liabilitas': return hasil(a.kode === 2004 ? 'Pendapatan Dimuka' : a.kode === 2008 ? 'Hutang Sewa' : 'Hutang');
    case 'Ekuitas': return hasil(a.kode === 3003 ? 'Prive' : 'Modal');
    case 'Pendapatan':
      // Diskon = pengurang pendapatan, diperlakukan seperti akun 5129 lama.
      if (a.kode === 4901) return hasil('Beban Operasional', 5129, 'Beban');
      return hasil(a.kode === 4001 ? 'Pendapatan Sewa' : 'Pendapatan Tambahan');
    default: {
      if (a.kode === 5005) return hasil('HPP Perawatan');
      if (a.kode === 5007) return hasil('Beban Penyusutan');
      if (a.kode === 5010) return hasil('Beban Bunga', 5107);
      const lama: Record<number, number> = { 5001: 5101, 5003: 5102, 5006: 5104, 5009: 5105, 5011: 5128, 5012: 5103 };
      return hasil('Beban Operasional', lama[a.kode] ?? a.kode);
    }
  }
}

/** Diskon sewa per bulan (YYYY-MM) dalam rentang tanggal. */
export async function diskonPerBulan(dari: string, sampai: string): Promise<{ bln: string; n: number }[]> {
  const sql = bukuBaru()
    ? `SELECT substr(t.tanggal, 1, 7) AS bln, SUM(j.debit - j.kredit) AS n FROM akt_jurnal j
       JOIN akt_transaksi t ON t.id = j.transaksi_id
       WHERE t.tanggal BETWEEN ? AND ? AND j.akun_kode = 4901 GROUP BY bln`
    : `SELECT substr(j.tanggal, 1, 7) AS bln, SUM(j.nominal) AS n FROM jurnal_transaksi j
       JOIN coa d ON d.kode = j.akun_debit_kode
       WHERE j.tanggal BETWEEN ? AND ? AND LOWER(d.nama_akun) LIKE '%beban diskon%' GROUP BY bln`;
  const r = await turso().execute({ sql, args: [dari, sampai] });
  return r.rows.map((x) => ({ bln: String(x.bln), n: Number(x.n ?? 0) }));
}
