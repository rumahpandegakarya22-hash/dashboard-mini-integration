const id = (n: number, d = 1) => n.toLocaleString('id-ID', { maximumFractionDigits: d });

/** Rupiah ringkas untuk sumbu grafik: 1,5 jt, 20 rb. */
export function rpRingkas(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e9) return `${id(n / 1e9)} M`;
  if (a >= 1e6) return `${id(n / 1e6)} jt`;
  if (a >= 1e3) return `${id(n / 1e3, 0)} rb`;
  return id(n, 0);
}
export const rpPenuh = (n: number | null): string => (n === null ? '–' : `Rp ${Math.round(n).toLocaleString('id-ID')}`);
export const persen = (n: number | null): string => (n === null ? '–' : `${id(n)}%`);
