import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { turso } from '@/lib/core/turso';
import { writeAudit } from '@/lib/core/audit';
import { hapusAkun, listAkun, tambahAkun, ubahAkun } from '@/lib/akuntansi/akun';
import { balasanGalat, jagaKeuangan } from '@/lib/akuntansi/http';

const isi = {
  nama: z.string().trim().min(1).max(100),
  kelompok: z.enum(['Aset', 'Liabilitas', 'Ekuitas', 'Pendapatan', 'Beban']),
  arusKas: z.enum(['Operasi', 'Investasi', 'Pendanaan']),
  kasBank: z.boolean()
};
const kode = z.number().int().positive();
const skemaTambah = z.object(isi);
const skemaUbah = z.object({ ...isi, aktif: z.boolean() }).partial().extend({ kode });
const skemaHapus = z.object({ kode });

/** Pola sama untuk tambah, ubah, hapus: cek peran, validasi, jalankan, catat. */
async function tulis<T>(req: NextRequest, skema: z.ZodType<T>, action: 'CREATE' | 'UPDATE', kerja: (data: T) => Promise<object>) {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  const p = skema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Isian belum lengkap atau tidak sesuai.', kode: 'INVALID' }, { status: 400 });
  try {
    const hasil = await kerja(p.data);
    await writeAudit({ requestId: crypto.randomUUID(), user, moduleId: 'keuangan', action, target: 'Turso → akt_akun', newData: { metode: req.method, ...(p.data as object), ...hasil }, status: 'sukses' });
    return NextResponse.json(hasil);
  } catch (e) {
    return balasanGalat(e);
  }
}

export async function GET() {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  try {
    return NextResponse.json({ akun: await listAkun(turso()) });
  } catch (e) {
    return balasanGalat(e);
  }
}

export const POST = (req: NextRequest) => tulis(req, skemaTambah, 'CREATE', async (d) => ({ kode: await tambahAkun(turso(), d) }));
export const PUT = (req: NextRequest) => tulis(req, skemaUbah, 'UPDATE', async ({ kode, ...ubahan }) => { await ubahAkun(turso(), kode, ubahan); return { kode }; });
export const DELETE = (req: NextRequest) => tulis(req, skemaHapus, 'UPDATE', async ({ kode }) => { await hapusAkun(turso(), kode); return { kode }; });
