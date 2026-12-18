import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { bukuBaru } from '@/lib/laporan/sumber';
import { daftarPenghuni, riwayatPenghuni } from '@/lib/akuntansi/riwayat';

const BOLEH = new Set(['owner', 'admin', 'finance', 'sales']);

/** Tanpa ?id: daftar penghuni. Dengan ?id: tagihan dan pembayaran penghuni itu. Hanya baca. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  if (!BOLEH.has(user.role)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!bukuBaru()) return NextResponse.json({ error: 'Buku baru belum aktif.' }, { status: 409 });
  try {
    const id = req.nextUrl.searchParams.get('id');
    const data = id ? await riwayatPenghuni(turso(), id) : await daftarPenghuni(turso());
    return NextResponse.json({ ok: true, data });
  } catch {
    return NextResponse.json({ error: 'Gagal membaca riwayat pembayaran.' }, { status: 500 });
  }
}
