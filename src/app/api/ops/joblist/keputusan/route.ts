import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { putuskanWo } from '@/lib/joblist';
import { pesanAman } from '@/lib/core/galat';

/** Owner menyetujui atau menolak work order yang ditujukan kepadanya. */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  if (user.role !== 'owner') return NextResponse.json({ error: 'Hanya Owner.' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'id tidak valid.' }, { status: 400 });

  try {
    const ok = await putuskanWo(id, String(body?.keputusan || ''), String(body?.alasan || ''), user.role, user.name);
    if (!ok) return NextResponse.json({ error: 'Pengajuan tidak ditemukan atau sudah diputuskan.' }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: pesanAman(e, 'Gagal menyimpan keputusan.') }, { status: 400 });
  }
}
