import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { turso } from '@/lib/core/turso';
import { writeAudit } from '@/lib/core/audit';
import { balasanGalat, jagaKeuangan } from '@/lib/akuntansi/http';
import { PERIODE } from '@/lib/akuntansi/tutup';
import { KEBIJAKAN_BAWAAN } from '@/lib/laporan/calk';

/** Status kunci bulan dan teks kebijakan CALK. */
export async function GET(req: NextRequest) {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  try {
    const periode = req.nextUrl.searchParams.get('periode') ?? '';
    if (!PERIODE.test(periode)) return NextResponse.json({ error: 'Periode tidak valid.' }, { status: 400 });
    const db = turso();
    const terkunci = (await db.execute({ sql: 'SELECT 1 FROM akt_periode_tutup WHERE periode = ?', args: [periode] })).rows.length > 0;
    const teks = (await db.execute("SELECT value FROM app_config WHERE key = 'calk_kebijakan'")).rows[0]?.value;
    return NextResponse.json({ terkunci, kebijakan: String(teks ?? KEBIJAKAN_BAWAAN) });
  } catch (e) {
    return balasanGalat(e);
  }
}

export async function POST(req: NextRequest) {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  const b = z.object({ kebijakan: z.string().trim().min(1).max(5000) }).safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: 'Teks kebijakan wajib diisi (maksimal 5000 karakter).' }, { status: 400 });
  try {
    await turso().execute({
      sql: "INSERT INTO app_config (key, value) VALUES ('calk_kebijakan', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      args: [b.data.kebijakan]
    });
    await writeAudit({ user, moduleId: 'keuangan', target: 'Turso → app_config calk_kebijakan', status: 'sukses', action: 'UPDATE', requestId: 'calk_kebijakan', newData: b.data });
    return NextResponse.json({ success: true });
  } catch (e) {
    return balasanGalat(e);
  }
}
