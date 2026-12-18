import type { Client } from '@libsql/client';
import type { KonteksEtl } from './jalankan';

export interface MasukanAgregat {
  pendapatan: number; bebanOpex: number; capex: number; availableRoomDays: number; occupiedRoomDays: number;
  pendapatanSewa: number; jatuhTempo: number; dibayar: number; piutang: number;
}

export function hitungAgregat(i: MasukanAgregat) {
  return {
    noi: i.pendapatan - i.bebanOpex,
    okupansiPct: i.availableRoomDays > 0 ? (i.occupiedRoomDays * 100) / i.availableRoomDays : null,
    revpar: i.availableRoomDays > 0 ? i.pendapatanSewa / i.availableRoomDays : null,
    collectionRate: i.jatuhTempo > 0 ? (i.dibayar * 100) / i.jatuhTempo : null
  };
}

const BULAN = (kolom: string) => `substr(${kolom}, 1, 4) || '-' || substr(${kolom}, 5, 2)`;

async function perBulan(bi: Client, sql: string, locationKey: number): Promise<Map<string, number>> {
  return new Map((await bi.execute({ sql, args: [locationKey] })).rows.map((r) => [String(r.bulan), Number(r.total ?? 0)]));
}

/** Menimpa seluruh baris 'actual' lokasi ini dari fakta BI. Bulan setelah bulan berjalan dilewati (pengakuan pendapatan berjadwal). */
export async function muatAgregat(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> {
  const q = (tabel: string, kolomTanggal: string, kolomNilai: string, syarat = '') =>
    perBulan(k.bi, `SELECT ${BULAN(kolomTanggal)} bulan, SUM(${kolomNilai}) total FROM ${tabel} WHERE location_key = ? ${syarat} GROUP BY bulan`, k.locationKey);
  const [pendapatan, sewa, opex, capex, tersedia, terisi, tempo, bayar] = await Promise.all([
    q('fact_revenue', 'date_key', 'amount'),
    q('fact_revenue r JOIN dim_account a ON a.account_key = r.account_key', 'r.date_key', 'r.amount', 'AND a.account_code IN (4001, 4901)'),
    q('fact_expenses', 'date_key', 'amount', "AND capex_opex_flag = 'OPEX'"),
    q('fact_expenses', 'date_key', 'amount', "AND capex_opex_flag = 'CAPEX'"),
    q('fact_occupancy', 'date_key', 'available_flag'),
    q('fact_occupancy', 'date_key', 'occupied_flag'),
    q('fact_billing', 'due_date_key', 'amount'),
    q('fact_payments', 'due_date_key', 'payment_amount')
  ]);
  const sekarang = k.hariIni.slice(0, 7);
  const bulan = [...new Set([pendapatan, sewa, opex, capex, tersedia, terisi, tempo, bayar].flatMap((m) => [...m.keys()]))].filter((b) => b <= sekarang).sort();

  let piutang = 0;
  const stmts = bulan.map((b) => {
    const g = (m: Map<string, number>) => m.get(b) ?? 0;
    piutang = Math.max(0, piutang + g(tempo) - g(bayar));
    const m: MasukanAgregat = {
      pendapatan: g(pendapatan), bebanOpex: g(opex), capex: g(capex), availableRoomDays: g(tersedia), occupiedRoomDays: g(terisi),
      pendapatanSewa: g(sewa), jatuhTempo: g(tempo), dibayar: g(bayar), piutang
    };
    const h = hitungAgregat(m);
    return {
      sql: `INSERT INTO agg_bulanan (location_key, bulan, pendapatan, pendapatan_sewa, beban_opex, capex, noi, available_room_days, occupied_room_days, okupansi_pct, revpar, collection_rate, piutang, label)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'actual')`,
      args: [k.locationKey, b, m.pendapatan, m.pendapatanSewa, m.bebanOpex, m.capex, h.noi, m.availableRoomDays, m.occupiedRoomDays, h.okupansiPct, h.revpar, h.collectionRate, m.piutang]
    };
  });
  await k.bi.batch([{ sql: "DELETE FROM agg_bulanan WHERE location_key = ? AND label = 'actual'", args: [k.locationKey] }, ...stmts], 'write');
  return { masuk: stmts.length, gagal: 0 };
}
