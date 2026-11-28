/* Validasi masukan menu Aturan Poin. Murni, dipakai API (dan tipe dipakai UI). */

import { z } from 'zod';

const bulat = (min: number, max: number, label: string) =>
  z.number({ invalid_type_error: `${label} harus angka.` }).int(`${label} harus angka bulat.`)
    .min(min, `${label} minimal ${min}.`).max(max, `${label} maksimal ${max}.`);

const ambang = bulat(1, 100, 'Ambang poin');
const rupiah = (label: string) => bulat(0, 100_000_000, label);

export const AturanSkema = z
  .object({
    kode: z.string().regex(/^[A-Z]\d{1,2}$/, 'Kode berupa satu huruf besar dan 1–2 angka, mis. R7.'),
    nama: z.string().trim().min(3, 'Nama minimal 3 karakter.').max(120, 'Nama maksimal 120 karakter.'),
    kelompok: z.enum(['ringan', 'sedang', 'berat']),
    poin: bulat(0, 100, 'Poin'),
    bukti: z.string().trim().max(300),
    dendaSatuan: rupiah('Denda per satuan'),
    satuan: z.string().trim().max(20).nullable(),
    suratLangsung: ambang.nullable(),
    batasUlang: bulat(1, 100, 'Batas ulang').nullable(),
    aktif: z.boolean(),
  })
  .refine((a) => a.dendaSatuan === 0 || !!a.satuan, { message: 'Isi nama satuan untuk denda per satuan.' });

export const TingkatSkema = z.object({
  ambang,
  nama: z.string().trim().min(3, 'Nama sanksi minimal 3 karakter.').max(120),
  denda: rupiah('Denda'),
  tindakan: z.string().trim().max(300),
  pesan: z.string().trim().max(1000),
  akhiriSewa: z.boolean(),
});

const tanggalSah = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

export const ParameterSkema = z.object({
  masaHangusHari: bulat(1, 3650, 'Masa hangus'),
  hariBersih: bulat(0, 365, 'Hari bersih'),
  poinTurun: bulat(0, 100, 'Poin dikurangi'),
  jendelaEskalasiHari: bulat(0, 365, 'Jendela eskalasi'),
  poinEskalasi: bulat(0, 100, 'Tambahan eskalasi'),
  jamPemberitahuan: bulat(1, 720, 'Batas pemberitahuan'),
  jamKeberatan: bulat(1, 720, 'Batas keberatan'),
  jamKeputusan: bulat(1, 720, 'Batas keputusan'),
  hariBayarDenda: bulat(1, 90, 'Batas bayar denda'),
  /** Kosong = poin belum diberlakukan. */
  berlakuSejak: z.string().refine((s) => s === '' || tanggalSah(s), 'Tanggal mulai berlaku tidak valid.'),
});

export type Aturan = z.infer<typeof AturanSkema>;
export type TingkatLengkap = z.infer<typeof TingkatSkema>;
export type Parameter = z.infer<typeof ParameterSkema>;
