import { angkaId, rp } from '@/lib/bi/kalkulator/format';

/** 'persen' menerima satuan persen (20 = 20%). null atau tak hingga tampil "tidak terdefinisi". */
export function teksMetrik(v: number | null, jenis: 'rp' | 'persen' | 'bulan'): string {
  if (v === null || !Number.isFinite(v)) return 'tidak terdefinisi';
  if (jenis === 'rp') return rp(v);
  if (jenis === 'persen') return `${angkaId(v, 1)}%`;
  return `${angkaId(v, 1)} bulan`;
}
