import type { Client } from '@libsql/client';
import type { InputKelayakan } from './tipe';

export interface AngkaAwal { jumlahKamar: number; hargaRata: number | null; pendapatanBulanan: number; bebanBulanan: number; okupansiPct: number | null; bulanDipakai: number }

/** Salinan angka historis lokasi operasional; bukan tautan. null untuk lokasi rencana atau tanpa data. */
export async function ambilAngkaAwal(bi: Client, locationKey: number): Promise<AngkaAwal | null> {
  const lok = (await bi.execute({ sql: 'SELECT status FROM dim_location WHERE location_key = ?', args: [locationKey] })).rows[0];
  if (!lok || lok.status !== 'operasional') return null;
  const bulan = (await bi.execute({
    sql: "SELECT pendapatan, beban_opex, okupansi_pct FROM agg_bulanan WHERE location_key = ? AND label = 'actual' ORDER BY bulan DESC LIMIT 12", args: [locationKey]
  })).rows;
  if (!bulan.length) return null;
  const rata = (f: (r: (typeof bulan)[number]) => number) => bulan.reduce((a, r) => a + f(r), 0) / bulan.length;
  const okup = bulan.filter((r) => r.okupansi_pct !== null);
  const kamar = Number((await bi.execute({ sql: 'SELECT COUNT(*) n FROM dim_room WHERE location_key = ? AND valid_to IS NULL', args: [locationKey] })).rows[0].n);
  const harga = (await bi.execute({
    sql: "SELECT AVG(nominal) h FROM harga_kamar_riwayat WHERE location_key = ? AND tier = '1' AND valid_to IS NULL", args: [locationKey]
  })).rows[0].h;
  return {
    jumlahKamar: kamar,
    hargaRata: harga === null ? null : Math.round(Number(harga)),
    pendapatanBulanan: Math.round(rata((r) => Number(r.pendapatan))),
    bebanBulanan: Math.round(rata((r) => Number(r.beban_opex))),
    okupansiPct: okup.length ? okup.reduce((a, r) => a + Number(r.okupansi_pct), 0) / okup.length : null,
    bulanDipakai: bulan.length
  };
}

export function terapkanAngkaAwal(input: InputKelayakan, a: AngkaAwal): InputKelayakan {
  return {
    ...input,
    pendapatan: [...input.pendapatan, { nama: 'Pendapatan sewa saat ini (salinan data)', nilaiBulanan: a.pendapatanBulanan, pertumbuhanTahunanPct: 0, mulaiBulan: 1, rampUpBulan: 0 }],
    biaya: [...input.biaya, { nama: 'Biaya operasional saat ini (salinan data)', nilaiBulanan: a.bebanBulanan, pertumbuhanTahunanPct: 0, mulaiBulan: 1, persenPendapatan: 0 }]
  };
}
