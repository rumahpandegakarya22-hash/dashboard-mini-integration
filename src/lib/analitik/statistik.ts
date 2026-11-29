/* Statistik untuk grafik analitik: distribusi frekuensi (histogram) dan Pareto. Murni, tanpa database. */

export interface Distribusi {
  n: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  lebar: number;
  kelas: { label: string; f: number }[];
}

export const bulatkan = (v: number, d = 2): number => Math.round(v * 10 ** d) / 10 ** d;
export const teksAngka = (v: number): string => bulatkan(v).toLocaleString('id-ID');

/** Angka "enak dibaca" (1, 2, 2,5, 5 x 10^n) yang tidak lebih kecil dari v. */
export function angkaBagus(v: number): number {
  if (v <= 0) return 1;
  const e = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((f) => f >= v / e - 1e-9) as number) * e;
}

/**
 * Jumlah kelas memakai aturan Sturges. Data bulat (bulan, tahun) memakai kelas "a–b" yang inklusif;
 * data kontinu (jam) memakai "a – <b" supaya tidak ada nilai yang jatuh di celah antar kelas.
 */
export function distribusi(data: number[], bulat: boolean): Distribusi | null {
  const x = [...data].sort((a, b) => a - b);
  const n = x.length;
  if (!n) return null;
  const min = x[0];
  const max = x[n - 1];
  const k = Math.ceil(1 + 3.322 * Math.log10(n));
  const lebar = bulat ? Math.max(1, Math.ceil((max - min + 1) / k)) : max > min ? angkaBagus((max - min) / k) : 1;
  const bawah = bulat ? min : Math.floor(min / lebar) * lebar;
  const jumlah = bulat ? Math.ceil((max - bawah + 1) / lebar) : Math.floor((max - bawah) / lebar + 1e-9) + 1;
  const kelas = Array.from({ length: jumlah }, (_, i) => {
    const a = bawah + i * lebar;
    const label = bulat ? (lebar === 1 ? String(a) : `${a}–${a + lebar - 1}`) : `${teksAngka(a)} – <${teksAngka(a + lebar)}`;
    return { label, f: 0 };
  });
  for (const v of x) kelas[Math.min(jumlah - 1, Math.floor((v - bawah) / lebar + 1e-9))].f++;
  const tengah = Math.floor(n / 2);
  return {
    n,
    mean: bulatkan(x.reduce((s, v) => s + v, 0) / n),
    median: bulatkan(n % 2 ? x[tengah] : (x[tengah - 1] + x[tengah]) / 2),
    min: bulatkan(min),
    max: bulatkan(max),
    lebar,
    kelas,
  };
}

export interface BarisPareto {
  label: string;
  nilai: number;
  kumulatif: number;
  persen: number;
  persenKumulatif: number;
}

/** Urut turun; "Lainnya" (asli maupun gabungan sisa) selalu di paling kanan sesuai kaidah Pareto. */
export function pareto(entri: Iterable<[string, number]>, maks = 8): BarisPareto[] {
  const semua = [...entri].filter(([, v]) => v > 0);
  let utama = semua.filter(([l]) => l !== 'Lainnya').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  let sisa = semua.filter(([l]) => l === 'Lainnya').reduce((s, [, v]) => s + v, 0);
  if (utama.length + (sisa ? 1 : 0) > maks) {
    sisa += utama.slice(maks - 1).reduce((s, [, v]) => s + v, 0);
    utama = utama.slice(0, maks - 1);
  }
  const urut: [string, number][] = sisa ? [...utama, ['Lainnya', sisa]] : utama;
  const total = urut.reduce((s, [, v]) => s + v, 0);
  let jalan = 0;
  return urut.map(([label, nilai]) => {
    jalan += nilai;
    return { label, nilai, kumulatif: jalan, persen: bulatkan((nilai / total) * 100, 1), persenKumulatif: bulatkan((jalan / total) * 100, 1) };
  });
}
