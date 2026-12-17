export interface AggBulan { bulan: string; pendapatan: number; pendapatanSewa: number; bebanOpex: number; noi: number; hariTerisi: number; hariTersedia: number }
export type MetrikYoY = 'pendapatan' | 'noi' | 'okupansi';

const nilaiMetrik = (r: AggBulan, m: MetrikYoY): number | null =>
  m === 'okupansi' ? (r.hariTersedia > 0 ? (r.hariTerisi / r.hariTersedia) * 100 : null) : r[m];

const tahunLalu = (bulan: string) => `${Number(bulan.slice(0, 4)) - 1}${bulan.slice(4)}`;

export function yoy(rows: AggBulan[], metrik: MetrikYoY) {
  const peta = new Map(rows.map((r) => [r.bulan, nilaiMetrik(r, metrik)]));
  return [...rows].sort((a, b) => a.bulan.localeCompare(b.bulan)).map((r) => {
    const nilai = nilaiMetrik(r, metrik);
    const lalu = peta.get(tahunLalu(r.bulan)) ?? null;
    return { bulan: r.bulan, nilai, tahunLalu: lalu, persen: nilai !== null && lalu !== null && lalu !== 0 ? ((nilai - lalu) / lalu) * 100 : null };
  });
}

export const cagr = (awal: number, akhir: number, tahun: number): number | null =>
  awal > 0 && tahun > 0 && akhir >= 0 ? (akhir / awal) ** (1 / tahun) - 1 : null;

export function cukupUntukYoY(rows: AggBulan[]): { cukup: boolean; bulanTerkumpul: number; dibutuhkan: 13 } {
  const n = new Set(rows.map((r) => r.bulan)).size;
  return { cukup: n >= 13, bulanTerkumpul: n, dibutuhkan: 13 };
}

/** Selisih pendapatan sewa = efek volume (hari terisi) + efek tarif (per hari terisi). Jumlah keduanya persis selisih. */
export function dekomposisiPendapatan(a: { hariTerisi: number; pendapatanSewa: number }, b: { hariTerisi: number; pendapatanSewa: number }) {
  if (a.hariTerisi <= 0 || b.hariTerisi <= 0) return null;
  const t0 = a.pendapatanSewa / a.hariTerisi, t1 = b.pendapatanSewa / b.hariTerisi;
  const volume = (b.hariTerisi - a.hariTerisi) * t0, tarif = (t1 - t0) * b.hariTerisi;
  return { volume, tarif, total: volume + tarif };
}
