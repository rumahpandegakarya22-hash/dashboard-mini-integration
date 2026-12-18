import { bangunArusKas } from './arus-kas';
import { metrikDari } from './skenario';
import type { InputKelayakan, ParamSkenario } from './tipe';

export interface SpekVariabel { variabel: 'pendapatanX' | 'biayaX' | 'modalX' | 'geserMulaiBulan'; jenis: 'segitiga' | 'seragam'; min: number; mode: number; maks: number }
export interface HasilMC {
  iterasi: number;
  npv: { rata: number; p5: number; p50: number; p95: number; min: number; maks: number };
  probNpvNegatif: number;
  irrTahunan: { p5: number | null; p50: number | null; p95: number | null; tidakTerdefinisi: number };
  paybackBulan: { p50: number | null; tidakTercapai: number };
  histogram: { dari: number; sampai: number; jumlah: number }[];
}

/** mulberry32. */
export function buatAcak(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** u dalam [0,1): invers CDF segitiga, atau seragam. */
export function sampel(s: SpekVariabel, u: number): number {
  const { min, mode, maks } = s;
  if (maks <= min) return min;
  if (s.jenis === 'seragam') return min + u * (maks - min);
  const f = (mode - min) / (maks - min);
  return u < f ? min + Math.sqrt(u * (maks - min) * (mode - min)) : maks - Math.sqrt((1 - u) * (maks - min) * (maks - mode));
}

function persentil(urut: number[], p: number): number {
  if (!urut.length) return NaN;
  const idx = (urut.length - 1) * p;
  const lo = Math.floor(idx);
  return urut[lo] + (urut[Math.min(lo + 1, urut.length - 1)] - urut[lo]) * (idx - lo);
}
const urut = (x: number[]) => [...x].sort((a, b) => a - b);
const pn = (x: number[], p: number): number | null => (x.length ? persentil(urut(x), p) : null);

export function jalankanMonteCarlo(input: InputKelayakan, spek: SpekVariabel[], o: { iterasi: number; seed: number }): HasilMC {
  const iterasi = Math.min(20000, Math.max(100, Math.round(o.iterasi)));
  const acak = buatAcak(o.seed);
  const npvs: number[] = [], irrs: number[] = [], paybacks: number[] = [];
  for (let i = 0; i < iterasi; i++) {
    const p: ParamSkenario = { ...input.skenario.dasar };
    for (const s of spek) p[s.variabel] = s.variabel === 'geserMulaiBulan' ? Math.round(sampel(s, acak())) : sampel(s, acak());
    const m = metrikDari(bangunArusKas(input, p), input.diskontoTahunanPct);
    npvs.push(m.npv);
    if (m.irrTahunan !== null) irrs.push(m.irrTahunan);
    if (m.paybackBulan !== null) paybacks.push(m.paybackBulan);
  }
  const u = urut(npvs);
  const min = u[0], maks = u[u.length - 1];
  const lebar = (maks - min) / 20;
  const histogram = Array.from({ length: 20 }, (_, k) => ({ dari: min + k * lebar, sampai: min + (k + 1) * lebar, jumlah: 0 }));
  for (const x of npvs) histogram[lebar === 0 ? 0 : Math.min(19, Math.floor((x - min) / lebar))].jumlah++;
  return {
    iterasi,
    npv: { rata: npvs.reduce((a, x) => a + x, 0) / iterasi, p5: persentil(u, 0.05), p50: persentil(u, 0.5), p95: persentil(u, 0.95), min, maks },
    probNpvNegatif: npvs.filter((x) => x < 0).length / iterasi,
    irrTahunan: { p5: pn(irrs, 0.05), p50: pn(irrs, 0.5), p95: pn(irrs, 0.95), tidakTerdefinisi: 1 - irrs.length / iterasi },
    paybackBulan: { p50: pn(paybacks, 0.5), tidakTercapai: 1 - paybacks.length / iterasi },
    histogram
  };
}
