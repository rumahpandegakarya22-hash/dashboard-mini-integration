export const diskontoBulanan = (tahunanPct: number): number => (1 + tahunanPct / 100) ** (1 / 12) - 1;

export const npv = (arus: number[], r: number): number => arus.reduce((a, x, t) => a + x / (1 + r) ** t, 0);

/** Akar NPV dengan bisection pada [-0,99; 10]; null bila tidak ada perubahan tanda atau akar tidak terkurung. */
export function irrBulanan(arus: number[]): number | null {
  if (!arus.some((x) => x > 0) || !arus.some((x) => x < 0)) return null;
  let lo = -0.99, hi = 10;
  let flo = npv(arus, lo);
  const fhi = npv(arus, hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return null;
  for (let i = 0; i < 200 && hi - lo > 1e-12; i++) {
    const mid = (lo + hi) / 2;
    const f = npv(arus, mid);
    if (f * flo <= 0) hi = mid; else { lo = mid; flo = f; }
  }
  return (lo + hi) / 2;
}

export function irrTahunan(arus: number[]): number | null {
  const b = irrBulanan(arus);
  if (b === null) return null;
  const t = (1 + b) ** 12 - 1;
  return Number.isFinite(t) ? t : null;
}

export function paybackBulan(arus: number[]): number | null {
  if (!arus.some((x) => x < 0)) return null;
  let kum = 0;
  for (let i = 0; i < arus.length; i++) {
    const sebelum = kum;
    kum += arus[i];
    if (i > 0 && sebelum < 0 && kum >= 0) return i - 1 + -sebelum / arus[i];
  }
  return null;
}

export function roiPct(arus: number[]): number | null {
  const neg = arus.filter((x) => x < 0).reduce((a, x) => a - x, 0);
  if (neg === 0) return null;
  const pos = arus.filter((x) => x > 0).reduce((a, x) => a + x, 0);
  return ((pos - neg) / neg) * 100;
}
