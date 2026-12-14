import { turso } from '@/lib/core/turso';
import { buildArusKas, buildLabaRugi, type LaporanTable } from '@/lib/laporan/generator';
import { bukuBaru } from '@/lib/laporan/sumber';
import type { Periode } from '../types';
import { barisKeuangan, type BarisKpi } from '../kpi-laporan';
import { ambilKpiLaporan } from './kpi';
import { perHari, type Titik } from '../grafik';
import { bebanNonOperasional, rincianLabaRugi, type Segmen } from '../ringkasan';

export interface TransaksiJurnal {
  tanggal: string; keterangan: string; debit: string; kredit: string; nominal: number;
}

export interface DataKinerjaKeuangan {
  periode: Periode;
  dibuat: Date;
  kasMasuk: number; kasKeluar: number; arusBersih: number; jumlahTransaksi: number;
  pendapatan: number; beban: number; laba: number;
  /** Penyusutan + bunga: dikurangkan di laba bersih, bukan bagian OPEX (`beban`). */
  nonOperasional?: number;
  perKategori: { kategori: string; total: number }[];
  transaksi: { tanggal: string; debit: string; kredit: string; nominal: number; keterangan: string }[];
  /** Rincian akun Laba Rugi untuk donut dan tabel detail. */
  komposisi?: { income: Segmen[]; opex: Segmen[]; nonOp?: Segmen[] };
  /** Kas masuk/keluar per hari (tanggal 1-31) untuk line chart. */
  harianKas?: { masuk: Titik[]; keluar: Titik[] };
  kpi: BarisKpi[];
}

// Angka diambil dari baris Laba Rugi / Arus Kas resmi, bukan dihitung ulang dari jurnal.
// Kas masuk/keluar = jumlah baris rincian arus kas (bukan subtotal, bukan saldo) yang positif/negatif.
export function ekstrakKeuangan(lr: LaporanTable, ak: LaporanTable) {
  const nilai = (t: LaporanTable, label: string, nama: string) => {
    const baris = t.baris.find(b => b.label === label);
    if (!baris) throw new Error(`Baris "${label}" tidak ditemukan di ${nama}.`);
    return baris.nilai ?? 0;
  };
  const pendapatan = nilai(lr, 'Total Pendapatan', 'Laba Rugi');
  const laba = nilai(lr, 'LABA BERSIH', 'Laba Rugi');
  let kasMasuk = 0;
  let kasKeluar = 0;
  for (const b of ak.baris) {
    if (b.seksi || b.bold || b.nilai == null) continue;
    if (b.nilai > 0) kasMasuk += b.nilai;
    else kasKeluar += -b.nilai;
  }
  const nonOperasional = bebanNonOperasional(lr);
  return { pendapatan, beban: pendapatan - laba - nonOperasional, nonOperasional, laba, kasMasuk, kasKeluar, arusBersih: nilai(ak, 'Kenaikan (Penurunan) Kas Bersih', 'Arus Kas') };
}

const teks = (v: unknown) => (v == null ? '' : String(v));
const angka = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };

export async function ambilTransaksiJurnal(periode: Periode): Promise<TransaksiJurnal[]> {
  // Buku baru: satu baris per transaksi; yang lebih dari dua akun digabung namanya.
  const res = await turso().execute({
    sql: bukuBaru()
      ? `SELECT t.tanggal, t.keterangan, SUM(j.debit) AS nominal,
                group_concat(CASE WHEN j.debit > 0 THEN a.nama END, ', ') AS debit,
                group_concat(CASE WHEN j.kredit > 0 THEN a.nama END, ', ') AS kredit
         FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id JOIN akt_akun a ON a.kode = j.akun_kode
         WHERE t.tanggal BETWEEN ? AND ? GROUP BY t.id ORDER BY t.tanggal, t.rowid`
      : `SELECT j.tanggal, j.keterangan, j.nominal, d.nama_akun AS debit, k.nama_akun AS kredit
         FROM jurnal_transaksi j LEFT JOIN coa d ON d.kode = j.akun_debit_kode LEFT JOIN coa k ON k.kode = j.akun_kredit_kode
         WHERE j.tanggal BETWEEN ? AND ? ORDER BY j.tanggal, j.id`,
    args: [periode.dari, periode.sampai],
  });
  return res.rows.map(r => ({ tanggal: teks(r.tanggal), keterangan: teks(r.keterangan), debit: teks(r.debit) || '-', kredit: teks(r.kredit) || '-', nominal: angka(r.nominal) }));
}

/** Gabungkan per nama kategori, buang total 0, urut dari terbesar (seri: abjad). */
export function susunKategori(rows: { kategori: string | null; total: number }[]): { kategori: string; total: number }[] {
  const peta = new Map<string, number>();
  for (const r of rows) {
    const nama = r.kategori?.trim() || 'Lainnya';
    peta.set(nama, (peta.get(nama) ?? 0) + r.total);
  }
  return [...peta]
    .filter(([, total]) => total !== 0)
    .map(([kategori, total]) => ({ kategori, total }))
    .sort((a, b) => b.total - a.total || a.kategori.localeCompare(b.kategori));
}

// Pengeluaran = mutasi bersih akun bertipe Beban (debit - kredit), selaras dengan beban Laba Rugi.
const TIPE_BEBAN = "('Beban', 'Beban Non-Operasional')";

async function ambilKategori(periode: Periode) {
  const res = await turso().execute({
    // 4901 (diskon) ikut dihitung seperti akun diskon lama yang bertipe Beban.
    sql: bukuBaru()
      ? `SELECT t.kategori AS kategori, SUM(j.debit - j.kredit) AS total
         FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id JOIN akt_akun a ON a.kode = j.akun_kode
         WHERE t.tanggal BETWEEN ? AND ? AND (a.kelompok = 'Beban' OR a.kode = 4901) GROUP BY t.kategori`
      : `SELECT j.kategori AS kategori,
                SUM(CASE WHEN d.tipe_akun IN ${TIPE_BEBAN} THEN j.nominal ELSE 0 END)
              - SUM(CASE WHEN k.tipe_akun IN ${TIPE_BEBAN} THEN j.nominal ELSE 0 END) AS total
         FROM jurnal_transaksi j LEFT JOIN coa d ON d.kode = j.akun_debit_kode LEFT JOIN coa k ON k.kode = j.akun_kredit_kode
         WHERE j.tanggal BETWEEN ? AND ? GROUP BY j.kategori`,
    args: [periode.dari, periode.sampai],
  });
  return susunKategori(res.rows.map(r => ({ kategori: r.kategori == null ? null : String(r.kategori), total: angka(r.total) })));
}

export interface KasHarianMentah { tanggal: string; masuk: number; keluar: number }

/** Kas masuk = debit ke Kas & Bank dengan lawan bukan kas; kas keluar = kredit dari Kas & Bank. Transfer antar kas saling meniadakan. */
export function susunKasHarian(rows: KasHarianMentah[], periode: Periode): { masuk: Titik[]; keluar: Titik[] } {
  return {
    masuk: perHari(rows.map(r => ({ tanggal: r.tanggal, nilai: r.masuk })), periode),
    keluar: perHari(rows.map(r => ({ tanggal: r.tanggal, nilai: r.keluar })), periode),
  };
}

async function ambilKasHarian(periode: Periode): Promise<KasHarianMentah[]> {
  const res = await turso().execute({
    // Buku baru: baris bukan-kas dari transaksi yang menyentuh kas; pembalik mengurangi arah semula.
    sql: bukuBaru()
      ? `SELECT t.tanggal AS tgl,
                SUM(CASE WHEN t.membalik_id IS NULL THEN j.kredit ELSE -j.debit END) AS masuk,
                SUM(CASE WHEN t.membalik_id IS NULL THEN j.debit ELSE -j.kredit END) AS keluar
         FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id JOIN akt_akun a ON a.kode = j.akun_kode
         WHERE t.tanggal BETWEEN ? AND ? AND a.kas_bank = 0
           AND EXISTS (SELECT 1 FROM akt_jurnal k JOIN akt_akun ka ON ka.kode = k.akun_kode WHERE k.transaksi_id = t.id AND ka.kas_bank = 1)
         GROUP BY t.tanggal`
      : `SELECT j.tanggal AS tgl,
                SUM(CASE WHEN d.grup_laporan = 'Kas & Bank' AND COALESCE(k.grup_laporan, '') != 'Kas & Bank' THEN j.nominal ELSE 0 END) AS masuk,
                SUM(CASE WHEN k.grup_laporan = 'Kas & Bank' AND COALESCE(d.grup_laporan, '') != 'Kas & Bank' THEN j.nominal ELSE 0 END) AS keluar
         FROM jurnal_transaksi j LEFT JOIN coa d ON d.kode = j.akun_debit_kode LEFT JOIN coa k ON k.kode = j.akun_kredit_kode
         WHERE j.tanggal BETWEEN ? AND ? GROUP BY j.tanggal`,
    args: [periode.dari, periode.sampai],
  });
  return res.rows.map(r => ({ tanggal: teks(r.tgl), masuk: angka(r.masuk), keluar: angka(r.keluar) }));
}

export async function ambilKinerjaKeuangan(periode: Periode, dibuat: Date = new Date()): Promise<DataKinerjaKeuangan> {
  const [lr, ak, jurnal, perKategori, dataKpi, kasHarian] = await Promise.all([
    buildLabaRugi(periode.dari, periode.sampai),
    buildArusKas(periode.dari, periode.sampai),
    ambilTransaksiJurnal(periode),
    ambilKategori(periode),
    ambilKpiLaporan(periode, dibuat, 'admin_finance'),
    ambilKasHarian(periode),
  ]);
  const { pendapatan, beban, nonOperasional, laba, kasMasuk, kasKeluar, arusBersih } = ekstrakKeuangan(lr, ak);
  return {
    periode, dibuat, kasMasuk, kasKeluar, arusBersih, jumlahTransaksi: jurnal.length,
    pendapatan, beban, nonOperasional, laba, perKategori,
    transaksi: jurnal.map(t => ({ tanggal: t.tanggal, debit: t.debit, kredit: t.kredit, nominal: t.nominal, keterangan: t.keterangan })),
    komposisi: rincianLabaRugi(lr),
    harianKas: susunKasHarian(kasHarian, periode),
    kpi: barisKeuangan(dataKpi),
  };
}
