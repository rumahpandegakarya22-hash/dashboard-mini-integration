import { z } from 'zod';
import type { InputKelayakan } from './tipe';
import type { SpekVariabel } from './monte-carlo';

const MAKS_ITEM = 50;
const angka = (min: number, max: number) => z.number().finite().min(min).max(max);
const rupiah = angka(0, 1e12);
const teks = z.string().max(80);
const bulan = z.number().int().min(0).max(180);
const daftar = <T extends z.ZodTypeAny>(t: T) => z.array(t).max(MAKS_ITEM);

const param = z.object({ pendapatanX: angka(0, 5), biayaX: angka(0, 5), modalX: angka(0, 5), geserMulaiBulan: z.number().int().min(-180).max(180) }).strict();

export const skemaInput = z.object({
  nama: teks,
  horizonBulan: z.number().int().min(1).max(180),
  diskontoTahunanPct: angka(0, 100),
  pajakPersen: angka(0, 100),
  nilaiResidu: rupiah,
  modal: daftar(z.object({ nama: teks, nominal: rupiah, bulan }).strict()),
  pendapatan: daftar(z.object({ nama: teks, nilaiBulanan: rupiah, pertumbuhanTahunanPct: angka(-100, 1000), mulaiBulan: bulan, rampUpBulan: bulan }).strict()),
  biaya: daftar(z.object({ nama: teks, nilaiBulanan: rupiah, pertumbuhanTahunanPct: angka(-100, 1000), mulaiBulan: bulan, persenPendapatan: angka(0, 100) }).strict()),
  skenario: z.object({ optimistis: param, dasar: param, pesimistis: param }).strict()
}).strict();

export function parseInput(raw: unknown): { ok: true; data: InputKelayakan } | { ok: false; error: string } {
  const r = skemaInput.safeParse(raw);
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues[0] ? `${r.error.issues[0].path.join('.')}: ${r.error.issues[0].message}` : 'Data tidak valid.' };
}

const spekMc = z.object({
  variabel: z.enum(['pendapatanX', 'biayaX', 'modalX', 'geserMulaiBulan']),
  jenis: z.enum(['segitiga', 'seragam']),
  min: angka(-180, 180), mode: angka(-180, 180), maks: angka(-180, 180)
}).strict()
  .refine((s) => s.min <= s.mode && s.mode <= s.maks, 'min harus ≤ mode ≤ maks')
  .refine((s) => s.variabel === 'geserMulaiBulan' || (s.min >= 0 && s.maks <= 5), 'Faktor simulasi harus di antara 0 dan 5');

export function parseSpek(raw: unknown): { ok: true; data: SpekVariabel[] } | { ok: false; error: string } {
  const r = z.array(spekMc).max(4).safeParse(raw);
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues[0]?.message ?? 'Spesifikasi simulasi tidak valid.' };
}
