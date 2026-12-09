import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { getMasterData } from '@/lib/master';
import { MODULES } from '@/lib/modules/registry';
import { bolehMaster } from '@/lib/core/akses-berkas';
import { rateLimitOk } from '@/lib/core/redis';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ type: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  const { type } = await params;
  if (!bolehMaster(user.role, type, MODULES)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!(await rateLimitOk(`master:${user.id}`, 120, 60))) {
    return NextResponse.json({ error: 'Terlalu banyak permintaan. Tunggu sebentar.' }, { status: 429 });
  }
  try {
    const data = await getMasterData(type);
    return NextResponse.json({ ok: true, data });
  } catch (e: any) {
    console.error('[master]', e);
    return NextResponse.json({ error: 'Terjadi kesalahan. Coba lagi.' }, { status: 400 });
  }
}
