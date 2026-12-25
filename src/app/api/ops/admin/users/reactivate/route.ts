import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser, reactivateUser } from '@/lib/core/auth';
import { isOpsRole, type Role } from '@/lib/core/roles';
import { pesanAman } from '@/lib/core/galat';

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  if (user.role !== 'owner') return NextResponse.json({ error: 'Hanya Owner yang bisa aktifkan kembali user.' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const { id, role } = body as { id?: string; role?: Role };
  if (!id) return NextResponse.json({ error: 'id wajib diisi.' }, { status: 400 });
  if (role !== undefined && !isOpsRole(role)) return NextResponse.json({ error: 'Role tidak valid.' }, { status: 400 });

  try {
    await reactivateUser(id, role);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: pesanAman(e, 'Gagal aktifkan user.') }, { status: 400 });
  }
}
