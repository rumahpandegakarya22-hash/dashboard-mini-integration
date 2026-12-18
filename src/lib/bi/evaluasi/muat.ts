import type { Client } from '@libsql/client';
import type { AggBulan } from './pertumbuhan';
import type { RentangHarga } from './elastisitas';

export async function muatAgg(bi: Client, locationKey: number): Promise<AggBulan[]> {
  const rs = await bi.execute({
    sql: `SELECT bulan, pendapatan, pendapatan_sewa, beban_opex, noi, occupied_room_days, available_room_days
          FROM agg_bulanan WHERE location_key = ? AND label = 'actual' ORDER BY bulan`, args: [locationKey]
  });
  return rs.rows.map((r) => ({
    bulan: String(r.bulan), pendapatan: Number(r.pendapatan), pendapatanSewa: Number(r.pendapatan_sewa), bebanOpex: Number(r.beban_opex),
    noi: Number(r.noi), hariTerisi: Number(r.occupied_room_days), hariTersedia: Number(r.available_room_days)
  }));
}

const PRIORITAS = ['log', 'manual', 'snapshot', 'rekonstruksi_invoice', 'rekonstruksi_booking'];

/** Satu baris per interval harga tier '1' (asal paling tepercaya menang bila ada beberapa), lengkap dengan jumlah prospek dan booking di interval itu. */
export async function muatRentangHarga(bi: Client, locationKey: number): Promise<RentangHarga[]> {
  const harga = (await bi.execute({
    sql: "SELECT tipe_kamar, nominal, valid_from, valid_to, asal FROM harga_kamar_riwayat WHERE location_key = ? AND tier = '1' ORDER BY tipe_kamar, valid_from", args: [locationKey]
  })).rows;
  const pilih = new Map<string, (typeof harga)[number]>();
  for (const r of harga) {
    const kunci = `${r.tipe_kamar}|${r.valid_from}`;
    const lama = pilih.get(kunci);
    if (!lama || PRIORITAS.indexOf(String(r.asal)) < PRIORITAS.indexOf(String(lama.asal))) pilih.set(kunci, r);
  }
  const funnel = (await bi.execute({
    sql: "SELECT tanggal, tahap, tipe_kamar FROM fact_funnel WHERE location_key = ? AND tahap IN ('lead', 'booking') AND tanggal IS NOT NULL", args: [locationKey]
  })).rows;
  // Akhir interval = awal interval terpilih berikutnya pada tipe yang sama, agar baris dengan valid_from kembar tidak berumur nol.
  const urut = [...pilih.values()].sort((a, b) => String(a.tipe_kamar).localeCompare(String(b.tipe_kamar)) || String(a.valid_from).localeCompare(String(b.valid_from)));
  return urut.map((r, i) => {
    const berikut = urut[i + 1] && urut[i + 1].tipe_kamar === r.tipe_kamar ? String(urut[i + 1].valid_from) : null;
    const akhir = berikut ?? (r.valid_to && String(r.valid_to) > String(r.valid_from) ? String(r.valid_to) : null);
    const dalam = funnel.filter((f) => f.tipe_kamar === r.tipe_kamar && String(f.tanggal) >= String(r.valid_from) && (akhir === null || String(f.tanggal) < akhir));
    return {
      tipe: String(r.tipe_kamar), dari: String(r.valid_from), sampai: akhir, harga: Number(r.nominal),
      prospek: dalam.filter((f) => f.tahap === 'lead').length, booking: dalam.filter((f) => f.tahap === 'booking').length
    };
  });
}

export async function muatBudgetProspek(bi: Client, locationKey: number, hariTerakhir = 90, hariIni: string): Promise<{ budget: number[]; tanpaBudget: number }> {
  const batas = new Date(`${hariIni}T00:00:00Z`);
  batas.setUTCDate(batas.getUTCDate() - hariTerakhir);
  const rs = (await bi.execute({
    sql: "SELECT budget FROM fact_funnel WHERE location_key = ? AND tahap = 'lead' AND tanggal >= ?", args: [locationKey, batas.toISOString().slice(0, 10)]
  })).rows;
  const valid = rs.filter((r) => r.budget !== null && Number(r.budget) > 0);
  return { budget: valid.map((r) => Number(r.budget)), tanpaBudget: rs.length - valid.length };
}

/** Hari terisi = selisih tanggal periode tagihan sewa (akhir eksklusif); tarif per hari dihitung dari net_rent. */
export async function muatPendapatanSegmen(bi: Client, locationKey: number): Promise<{ segmen: string | null; pendapatanSewa: number; hariTerisi: number }[]> {
  const rs = await bi.execute({
    sql: `SELECT t.customer_segment segmen, SUM(r.net_rent) sewa, SUM(CAST(julianday(r.rental_end_date) - julianday(r.rental_start_date) AS INTEGER)) hari
          FROM fact_rentals r LEFT JOIN dim_tenant t ON t.tenant_key = r.tenant_key
          WHERE r.location_key = ? AND r.label = 'actual' AND r.rental_start_date IS NOT NULL AND r.rental_end_date IS NOT NULL
          GROUP BY t.customer_segment ORDER BY t.customer_segment`, args: [locationKey]
  });
  return rs.rows.map((r) => ({ segmen: r.segmen === null ? null : String(r.segmen), pendapatanSewa: Number(r.sewa ?? 0), hariTerisi: Number(r.hari ?? 0) }));
}
