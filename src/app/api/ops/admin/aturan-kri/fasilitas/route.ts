import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/core/auth';
import { writeAudit } from '@/lib/core/audit';
import { turso } from '@/lib/core/turso';
import { aturFasilitas, bacaFasilitas, GalatKri, tambahFasilitas } from '@/lib/kri/db';
import { FasilitasKriSkema } from '@/lib/kri/skema';

/** Daftar fasilitas yang dipantau KRI. Hanya Owner yang mengelola. */

async function gate() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  if (user.role !== 'owner') return { error: NextResponse.json({ error: 'Hanya Owner yang bisa mengelola fasilitas KRI.' }, { status: 403 }) };
  return { user };
}

const tolak = (pesan: string, status = 400) => NextResponse.json({ error: pesan }, { status });

function gagal(e: unknown) {
  if (e instanceof GalatKri) return tolak(e.message, 409);
  console.error('[api/ops/admin/aturan-kri/fasilitas]', e);
  return tolak('Terjadi kesalahan pada server.', 500);
}

const AturSkema = z.object({ id: z.number().int().positive(), aktif: z.boolean() });

export async function GET() {
  const g = await gate();
  if (g.error) return g.error;
  try {
    return NextResponse.json({ ok: true, data: await bacaFasilitas(turso()) });
  } catch (e) {
    return gagal(e);
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g.error) return g.error;
  const b = (await req.json().catch(() => null)) as { data?: unknown } | null;
  const cek = FasilitasKriSkema.safeParse(b?.data);
  if (!cek.success) return tolak(cek.error.issues[0]?.message ?? 'Isian tidak valid.');
  try {
    const db = turso();
    await tambahFasilitas(db, cek.data.nama, g.user!.username);
    await writeAudit({
      requestId: `fasilitas-kri-${Date.now()}`, user: g.user!, moduleId: 'aturan-kri', action: 'CREATE',
      target: 'Turso → kri_fasilitas', newData: cek.data, status: 'sukses',
    });
    return NextResponse.json({ ok: true, data: await bacaFasilitas(db) });
  } catch (e) {
    return gagal(e);
  }
}

export async function PATCH(req: NextRequest) {
  const g = await gate();
  if (g.error) return g.error;
  const b = (await req.json().catch(() => null)) as { data?: unknown } | null;
  const cek = AturSkema.safeParse(b?.data);
  if (!cek.success) return tolak('Isian tidak valid.');
  try {
    const db = turso();
    await aturFasilitas(db, cek.data.id, cek.data.aktif);
    await writeAudit({
      requestId: `fasilitas-kri-${Date.now()}`, user: g.user!, moduleId: 'aturan-kri', action: 'UPDATE',
      target: 'Turso → kri_fasilitas', newData: cek.data, status: 'sukses',
    });
    return NextResponse.json({ ok: true, data: await bacaFasilitas(db) });
  } catch (e) {
    return gagal(e);
  }
}
