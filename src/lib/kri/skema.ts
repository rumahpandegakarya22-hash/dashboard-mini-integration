import { z } from 'zod';

const tanggalIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal awal harus berformat YYYY-MM-DD.').refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, 'Tanggal awal tidak valid.');

export const AturanKriSkema = z.object({
  id: z.number().int().positive().optional(),
  nama: z.string().trim().min(1, 'Nama wajib diisi.').max(80, 'Nama maksimal 80 karakter.'),
  fasilitas: z.string().trim().min(1, 'Fasilitas wajib diisi.').max(80, 'Fasilitas maksimal 80 karakter.'),
  jenisPerawatan: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().trim().max(80).nullable()),
  intervalHari: z.number().int('Interval harus bilangan bulat.').min(1, 'Interval minimal 1 hari.').max(3650, 'Interval maksimal 3650 hari.'),
  akanDatangHari: z.number().int('Harus bilangan bulat.').min(0, 'Minimal 0 hari.').max(365, 'Maksimal 365 hari.').default(14),
  tanggalAwal: tanggalIso,
  aktif: z.boolean(),
});

export type AturanKriInput = z.infer<typeof AturanKriSkema>;

export const FasilitasKriSkema = z.object({
  nama: z.string().trim().min(1, 'Nama fasilitas wajib diisi.').max(80, 'Nama fasilitas maksimal 80 karakter.'),
});
