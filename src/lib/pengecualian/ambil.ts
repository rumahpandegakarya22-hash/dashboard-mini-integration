import { turso } from '@/lib/core/turso';
import { nowWib } from '@/lib/core/validate';
import { loadTargets } from '@/lib/dashboard/targets-db';
import { ambilKpiLaporan } from '@/lib/laporan-bulanan/builders/kpi';
import { ringkasPerDivisi, type DataKpi } from '@/lib/laporan-bulanan/kpi-laporan';
import { periodeSebelumnya } from '@/lib/laporan-bulanan/periode';
import { susun as susunTanggal } from '@/lib/format-tanggal';
import { susunPengecualian, type MentahMbe, type Pengecualian, type TiketMbe } from './susun';

const teks = (v: unknown) => (v == null ? '' : String(v));
const mungkin = (v: unknown) => (v ? String(v) : null);

/** `jumlah_bulan` bisa kosong pada invoice lama: dihitung dari periodenya, supaya tidak otomatis dianggap bulanan. */
function lamaBulan(jumlah: unknown, awal: string, akhir: string): number {
  const n = Number(jumlah ?? 0);
  if (n > 0) return n;
  const hari = (Date.parse(akhir.slice(0, 10)) - Date.parse(awal.slice(0, 10))) / 86_400_000;
  return Number.isFinite(hari) ? Math.round(hari / 30.4375) : 0;
}

/**
 * Peringatan per `acuan`. `kpi` diisi laporan (KPI bulan laporan); dashboard menghitung KPI bulan terakhir
 * yang sudah selesai, karena target bulanan di bulan berjalan hampir pasti "belum tercapai".
 */
export async function ambilPengecualian(
  acuan: Date = new Date(),
  kpi?: { data: DataKpi; label: string },
): Promise<{ daftar: Pengecualian[]; per: string }> {
  const db = turso();
  const lalu = periodeSebelumnya(acuan);
  const [target, kpiPakai, komplain, cm, pm, invoice, hunian, pelanggaran, kecelakaan] = await Promise.all([
    loadTargets(),
    kpi
      ? Promise.resolve(kpi)
      : ambilKpiLaporan(lalu, acuan, 'owner').then((data) => ({ data, label: lalu.label })).catch((e) => {
          console.error('[pengecualian] gagal hitung KPI:', e);
          return null;
        }),
    db.execute('SELECT title, category, tipe, status, reported_at, responded_at, resolved_at FROM tenant_complain'),
    db.execute('SELECT id_tiket, lokasi_item AS item, status, COALESCE(tanggal_lapor, tanggal_kerusakan) AS tanggal, lapor_pada, ditindak_pada, tanggal_selesai FROM maintenance_cm'),
    // Pada maintenance_pm nama fasilitas tersimpan di sumber_laporan (lihat handlers/maintenance.ts).
    db.execute('SELECT id_tiket, sumber_laporan AS item, status, tanggal_lapor AS tanggal, NULL AS lapor_pada, NULL AS ditindak_pada, tanggal_selesai FROM maintenance_pm'),
    db.execute('SELECT id_penghuni, periode_awal, periode_akhir, tanggal_pembayaran, jumlah_bulan FROM invoice_sewa WHERE void_pada IS NULL AND id_penghuni IS NOT NULL AND periode_akhir IS NOT NULL'),
    db.execute('SELECT id_penghuni, nama, no_kamar, tanggal_mulai, tanggal_selesasi FROM occupancy_history'),
    db.execute("SELECT id_penghuni, tanggal FROM pelanggaran_peraturan WHERE void_pada IS NULL AND COALESCE(status, 'berlaku') = 'berlaku'"),
    db.execute('SELECT tanggal, lokasi FROM kecelakaan_kerja'),
  ]);

  const jadiTiket = (rows: typeof cm.rows): TiketMbe[] =>
    rows.map((r) => ({
      id: teks(r.id_tiket), item: teks(r.item), status: teks(r.status), tanggal: teks(r.tanggal),
      laporPada: mungkin(r.lapor_pada), ditindakPada: mungkin(r.ditindak_pada), selesai: mungkin(r.tanggal_selesai),
    }));

  const mentah: MentahMbe = {
    komplain: komplain.rows.map((r) => ({
      judul: teks(r.title) || teks(r.category), tipe: teks(r.tipe), status: teks(r.status),
      lapor: teks(r.reported_at), respons: mungkin(r.responded_at), selesai: mungkin(r.resolved_at),
    })),
    cm: jadiTiket(cm.rows),
    pm: jadiTiket(pm.rows),
    invoice: invoice.rows.map((r) => ({
      id: teks(r.id_penghuni), akhir: teks(r.periode_akhir), bayar: mungkin(r.tanggal_pembayaran),
      bulan: lamaBulan(r.jumlah_bulan, teks(r.periode_awal), teks(r.periode_akhir)),
    })),
    hunian: hunian.rows.map((r) => ({ id: teks(r.id_penghuni), nama: teks(r.nama), kamar: teks(r.no_kamar), mulai: teks(r.tanggal_mulai), selesai: mungkin(r.tanggal_selesasi) })),
    pelanggaran: pelanggaran.rows.map((r) => ({ id: teks(r.id_penghuni), tanggal: teks(r.tanggal) })),
    kecelakaan: kecelakaan.rows.map((r) => ({ tanggal: teks(r.tanggal), lokasi: teks(r.lokasi) })),
    kpiBelum: kpiPakai
      ? ringkasPerDivisi(kpiPakai.data).flatMap((v) => v.belumDaftar.map((b) => `${v.divisi} · ${b.nama}: ${b.nilai} (target ${b.target})`))
      : null,
    kpiLabel: kpiPakai?.label ?? lalu.label,
  };

  const [y, b, h] = nowWib(acuan).slice(0, 10).split('-').map(Number);
  return { daftar: susunPengecualian(mentah, target, acuan), per: susunTanggal(h, b - 1, y) };
}
