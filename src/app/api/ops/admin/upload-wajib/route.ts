import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { hanyaOwner } from '@/lib/core/roles';
import { ambilUploadNonaktif, aturUploadWajib, daftarUploadWajib } from '@/lib/upload-wajib';

async function gate() {
  const user = await getSessionUser();
  return user && hanyaOwner(user.role) ? user : null;
}

export async function GET() {
  if (!(await gate())) return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  const nonaktif = await ambilUploadNonaktif();
  return NextResponse.json({ ok: true, items: daftarUploadWajib().map((i) => ({ ...i, wajib: !nonaktif.has(i.id) })) });
}

export async function POST(req: Request) {
  const user = await gate();
  if (!user) return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; wajib?: unknown };
  const id = String(body.id ?? '');
  if (typeof body.wajib !== 'boolean' || !daftarUploadWajib().some((i) => i.id === id)) {
    return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 });
  }
  await aturUploadWajib(id, body.wajib, user.name);
  return NextResponse.json({ ok: true });
}
