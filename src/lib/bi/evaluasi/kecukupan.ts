import type { Client } from '@libsql/client';

export interface LaporanKecukupan {
  bulanAgregat: number; bulanPertama: string | null;
  perubahanHargaPerTipe: { tipe: string; log: number; snapshot: number; rekonstruksi: number }[];
  prospekDenganBudget: number; prospekTanpaBudget: number;
  prospekPerTipe: { tipe: string; jumlah: number }[];
  segmenTerisi: number; segmenKosong: number;
}

const n = (v: unknown) => Number(v ?? 0);

export async function cekKecukupanData(bi: Client, locationKey: number): Promise<LaporanKecukupan> {
  const q = async (sql: string) => (await bi.execute({ sql, args: [locationKey] })).rows;
  const agg = (await q('SELECT COUNT(*) n, MIN(bulan) b FROM agg_bulanan WHERE location_key = ?'))[0];
  const harga = await q(`SELECT tipe_kamar tipe,
      SUM(asal = 'log') log, SUM(asal = 'snapshot') snapshot, SUM(asal LIKE 'rekonstruksi%') rekonstruksi
    FROM harga_kamar_riwayat WHERE location_key = ? AND tier = '1' GROUP BY tipe_kamar ORDER BY tipe_kamar`);
  const lead = (await q(`SELECT SUM(budget > 0) dengan, SUM(budget IS NULL OR budget <= 0) tanpa FROM fact_funnel WHERE location_key = ? AND tahap = 'lead'`))[0];
  const perTipe = await q(`SELECT COALESCE(tipe_kamar, 'Tidak diketahui') tipe, COUNT(*) jumlah FROM fact_funnel WHERE location_key = ? AND tahap = 'lead' GROUP BY 1 ORDER BY 1`);
  const seg = (await bi.execute('SELECT SUM(customer_segment IS NOT NULL) isi, SUM(customer_segment IS NULL) kosong FROM dim_tenant')).rows[0];
  return {
    bulanAgregat: n(agg.n), bulanPertama: agg.b ? String(agg.b) : null,
    perubahanHargaPerTipe: harga.map((r) => ({ tipe: String(r.tipe), log: n(r.log), snapshot: n(r.snapshot), rekonstruksi: n(r.rekonstruksi) })),
    prospekDenganBudget: n(lead.dengan), prospekTanpaBudget: n(lead.tanpa),
    prospekPerTipe: perTipe.map((r) => ({ tipe: String(r.tipe), jumlah: n(r.jumlah) })),
    segmenTerisi: n(seg.isi), segmenKosong: n(seg.kosong)
  };
}
