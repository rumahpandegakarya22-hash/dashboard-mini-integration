import type { Client } from '@libsql/client';
import type { Lokasi, PilihanLokasi } from './lokasi';

export interface AggRow {
  locationKey: number; bulan: string; pendapatan: number; bebanOpex: number; capex: number; noi: number;
  availableRoomDays: number; occupiedRoomDays: number; okupansiPct: number | null; revpar: number | null; collectionRate: number | null; piutang: number;
}

const jumlah = (rows: AggRow[], f: (r: AggRow) => number) => rows.reduce((a, r) => a + f(r), 0);

/** Gabung lokasi per bulan (terbaru dulu). Rasio dihitung ulang dari jumlah, bukan dirata-rata; collection rate hanya bila satu lokasi. */
export function gabungBulanan(rows: AggRow[]): AggRow[] {
  const perBulan = new Map<string, AggRow[]>();
  for (const r of rows) perBulan.set(r.bulan, [...(perBulan.get(r.bulan) ?? []), r]);
  return [...perBulan.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([bulan, g]) => {
    const tersedia = jumlah(g, (r) => r.availableRoomDays);
    const terisi = jumlah(g, (r) => r.occupiedRoomDays);
    return {
      locationKey: g.length === 1 ? g[0].locationKey : 0, bulan,
      pendapatan: jumlah(g, (r) => r.pendapatan), bebanOpex: jumlah(g, (r) => r.bebanOpex), capex: jumlah(g, (r) => r.capex), noi: jumlah(g, (r) => r.noi),
      availableRoomDays: tersedia, occupiedRoomDays: terisi,
      okupansiPct: tersedia > 0 ? (terisi * 100) / tersedia : null,
      revpar: tersedia > 0 ? jumlah(g, (r) => (r.revpar ?? 0) * r.availableRoomDays) / tersedia : null,
      collectionRate: g.length === 1 ? g[0].collectionRate : null,
      piutang: jumlah(g, (r) => r.piutang)
    };
  });
}

/** 12 bulan terbaru sesuai pilihan lokasi. Lokasi berstatus rencana tidak punya angka; gabungan hanya lokasi operasional. */
export async function ambilBulanan(bi: Client, pilihan: PilihanLokasi, daftar: Lokasi[]): Promise<AggRow[]> {
  const kunci = (pilihan.mode === 'satu' ? [pilihan.lokasi] : daftar).filter((l) => l.status === 'operasional').map((l) => l.locationKey);
  if (!kunci.length) return [];
  const r = await bi.execute({
    sql: `SELECT location_key, bulan, pendapatan, beban_opex, capex, noi, available_room_days, occupied_room_days, okupansi_pct, revpar, collection_rate, piutang
          FROM agg_bulanan WHERE label = 'actual' AND location_key IN (${kunci.map(() => '?').join(', ')}) ORDER BY bulan DESC`,
    args: kunci
  });
  const angka = (v: unknown) => (v == null ? null : Number(v));
  return gabungBulanan(r.rows.map((x) => ({
    locationKey: Number(x.location_key), bulan: String(x.bulan), pendapatan: Number(x.pendapatan), bebanOpex: Number(x.beban_opex), capex: Number(x.capex), noi: Number(x.noi),
    availableRoomDays: Number(x.available_room_days), occupiedRoomDays: Number(x.occupied_room_days), okupansiPct: angka(x.okupansi_pct), revpar: angka(x.revpar),
    collectionRate: angka(x.collection_rate), piutang: Number(x.piutang)
  }))).slice(0, 12);
}
