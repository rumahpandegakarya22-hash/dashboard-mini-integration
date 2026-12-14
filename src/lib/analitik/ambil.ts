import { turso } from '@/lib/core/turso';
import { pastikanPenyusutanTerkini } from '@/lib/laporan/penyusutan';
import { barisLaporan, bukuBaru, type AkunBaru } from '@/lib/laporan/sumber';
import { nowWib } from '@/lib/core/validate';
import { daftarBulan, susunAnalitik, type Mentah, type SpekGrafik, type Tiket } from './susun';

const teks = (v: unknown) => (v == null ? '' : String(v));
const mungkin = (v: unknown) => (v ? String(v) : null);
const angka = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };

const tiket = (kolomTanggal: string, tabel: string, waktu: string) =>
  `SELECT kategori, biaya, ${kolomTanggal} AS tanggal, ${waktu}, tanggal_selesai, status FROM ${tabel}`;

/** Semua grafik analitik untuk `jumlahBulan` bulan yang berakhir di `akhirKode` (YYYY-MM). */
export async function ambilAnalitik(akhirKode: string, jumlahBulan = 12, dibuat: Date = new Date()): Promise<{ grafik: SpekGrafik[]; rentang: string }> {
  const bulan = daftarBulan(akhirKode, jumlahBulan);
  const hariIni = nowWib(dibuat).slice(0, 10);
  const ujung = bulan[bulan.length - 1].sampai;
  await pastikanPenyusutanTerkini();
  const db = turso();
  const [kamar, hunian, komplain, cm, pm, beban, inspeksi, wo, aktif] = await Promise.all([
    db.execute('SELECT COUNT(*) AS n FROM kamar'),
    db.execute('SELECT no_kamar, tanggal_mulai, tanggal_selesasi FROM occupancy_history'),
    db.execute('SELECT category, tipe, status, reported_at, responded_at FROM tenant_complain'),
    db.execute(tiket('tanggal_kerusakan', 'maintenance_cm', 'lapor_pada, ditindak_pada')),
    db.execute(tiket('tanggal_lapor', 'maintenance_pm', 'NULL AS lapor_pada, NULL AS ditindak_pada')),
    // Debit akun beban menambah, kredit (pembalik/void) mengurangi. 5129 = diskon, pengurang pendapatan.
    db.execute({
      sql: bukuBaru()
        ? `SELECT substr(t.tanggal, 1, 7) AS bulan, a.kode, a.nama AS nama_akun, a.kelompok, a.kas_bank, a.induk_kode, a.arus_kas,
                  SUM(j.debit - j.kredit) AS nilai
           FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id JOIN akt_akun a ON a.kode = j.akun_kode
           WHERE a.kelompok = 'Beban' AND t.tanggal BETWEEN ? AND ?
           GROUP BY bulan, a.kode`
        : `SELECT substr(j.tanggal, 1, 7) AS bulan, c.kode, c.nama_akun,
                  SUM(CASE WHEN j.akun_debit_kode = c.kode THEN j.nominal ELSE -j.nominal END) AS nilai
           FROM jurnal_transaksi j JOIN coa c ON c.kode IN (j.akun_debit_kode, j.akun_kredit_kode)
           WHERE c.tipe_akun LIKE 'Beban%' AND c.kode <> 5129 AND j.tanggal BETWEEN ? AND ?
           GROUP BY bulan, c.kode, c.nama_akun`,
      args: [bulan[0].dari, hariIni < ujung ? hariIni : ujung],
    }),
    db.execute('SELECT tanggal FROM inspeksi_kebersihan UNION ALL SELECT tanggal FROM inspeksi_fasilitas'),
    db.execute('SELECT COALESCE(updated_at, tanggal_input) AS tanggal, tujuan_divisi, status FROM work_orders'),
    db.execute('SELECT tanggal_lahir, tanggal_masuk FROM active_tenant'),
  ]);

  const jadiTiket = (rows: typeof cm.rows): Tiket[] =>
    rows.map((r) => ({
      kategori: teks(r.kategori), biaya: angka(r.biaya), tanggal: teks(r.tanggal),
      laporPada: mungkin(r.lapor_pada), ditindakPada: mungkin(r.ditindak_pada),
      selesai: mungkin(r.tanggal_selesai), status: teks(r.status),
    }));

  const mentah: Mentah = {
    jumlahKamar: angka(kamar.rows[0]?.n),
    hunian: hunian.rows.map((r) => ({ kamar: teks(r.no_kamar), mulai: teks(r.tanggal_mulai), selesai: mungkin(r.tanggal_selesasi) })),
    komplain: komplain.rows.map((r) => ({ kategori: teks(r.category), tipe: teks(r.tipe), status: teks(r.status), lapor: teks(r.reported_at), respons: mungkin(r.responded_at) })),
    cm: jadiTiket(cm.rows),
    pm: jadiTiket(pm.rows),
    beban: beban.rows.map((r) => ({ bulan: teks(r.bulan), kode: bukuBaru() ? barisLaporan(r as unknown as AkunBaru).kode : angka(r.kode), nama: teks(r.nama_akun).replace(/^Beban\s+/i, ''), nilai: angka(r.nilai) })),
    inspeksi: inspeksi.rows.map((r) => teks(r.tanggal)),
    wo: wo.rows.map((r) => ({ tanggal: teks(r.tanggal), tujuan: teks(r.tujuan_divisi), status: teks(r.status) })),
    aktif: aktif.rows.map((r) => ({ lahir: teks(r.tanggal_lahir), masuk: teks(r.tanggal_masuk) })),
  };

  return {
    grafik: susunAnalitik(mentah, bulan, hariIni),
    rentang: `${bulan[0].label} – ${bulan[bulan.length - 1].label}`,
  };
}
