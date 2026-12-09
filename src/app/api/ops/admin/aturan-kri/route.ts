import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { writeAudit } from '@/lib/core/audit';
import { turso } from '@/lib/core/turso';
import { bacaAturan, GalatKri, simpanAturan } from '@/lib/kri/db';
import { AturanKriSkema } from '@/lib/kri/skema';

/** Aturan KRI perawatan. Hanya Owner yang membaca dan mengubah. */

async function gate() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  if (user.role !== 'owner') return { error: NextResponse.json({ error: 'Hanya Owner yang bisa mengelola aturan KRI.' }, { status: 403 }) };
  return { user };
}

const tolak = (pesan: string, status = 400) => NextResponse.json({ error: pesan }, { status });

function gagal(e: unknown) {
  if (e instanceof GalatKri) return tolak(e.message, 409);
  console.error('[api/ops/admin/aturan-kri]', e);
  return tolak('Terjadi kesalahan pada server.', 500);
}

export async function GET() {
  const g = await gate();
  if (g.error) return g.error;
  try {
    return NextResponse.json({ ok: true, data: await bacaAturan(turso()) });
  } catch (e) {
    return gagal(e);
  }
}

export async function PUT(req: NextRequest) {
  const g = await gate();
  if (g.error) return g.error;
  const b = (await req.json().catch(() => null)) as { data?: unknown } | null;
  const cek = AturanKriSkema.safeParse(b?.data);
  if (!cek.success) return tolak(cek.error.issues[0]?.message ?? 'Isian tidak valid.');

  try {
    const db = turso();
    const sebelum = await bacaAturan(db);
    await simpanAturan(db, cek.data, g.user!.username);
    await writeAudit({
      requestId: `aturan-kri-${Date.now()}`, user: g.user!, moduleId: 'aturan-kri', action: 'UPDATE',
      target: 'Turso → kri_aturan', oldData: sebelum.find((x) => x.id === cek.data.id), newData: cek.data, status: 'sukses',
    });
    return NextResponse.json({ ok: true, data: await bacaAturan(db) });
  } catch (e) {
    return gagal(e);
  }
}
