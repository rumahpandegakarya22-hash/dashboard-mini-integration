import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { canAccess } from '@/lib/core/roles';
import { turso } from '@/lib/core/turso';
import { writeAudit } from '@/lib/core/audit';
import { isStatusPengaduan } from '@/lib/core/complain';
import { daftarMasukanAnonim, tanggapiMasukanAnonim } from '@/lib/masukan-anonim-db';
import { MEREK } from '@/config/merek';
import { fiturMati } from '@/lib/core/fitur';

// Sengaja tanpa Maintenance kamar: pengirim tidak diketahui.

async function gate() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  if (!canAccess(user.role, 'feedback')) {
    return { error: NextResponse.json({ error: 'Divisi kamu tidak menangani pengaduan penghuni.' }, { status: 403 }) };
  }
  return { user };
}

export async function GET(req: NextRequest) {
  if (!MEREK.temanRara) return fiturMati();
  const g = await gate();
  if (g.error) return g.error;

  const semua = req.nextUrl.searchParams.get('filter') === 'semua';
  return NextResponse.json({ ok: true, data: await daftarMasukanAnonim(turso(), semua) });
}

export async function PATCH(req: NextRequest) {
  if (!MEREK.temanRara) return fiturMati();
  const g = await gate();
  if (g.error) return g.error;
  const user = g.user!;
  const t0 = Date.now();

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body bukan JSON yang valid.' }, { status: 400 });
  }

  const id = String(body.id ?? '').trim();
  const status = String(body.status ?? '').trim();
  const tanggapan = String(body.tanggapan ?? '').trim();

  if (!id) return NextResponse.json({ error: 'ID masukan wajib diisi.' }, { status: 400 });
  if (!isStatusPengaduan(status)) {
    return NextResponse.json({ error: `Status "${status}" tidak dikenal.` }, { status: 400 });
  }
  if (tanggapan.length > 2000) {
    return NextResponse.json({ error: 'Tanggapan maksimal 2000 karakter.' }, { status: 400 });
  }
  if ((status === 'Selesai' || status === 'Dibatalkan') && !tanggapan) {
    return NextResponse.json(
      { error: 'Isi tanggapan dulu sebelum menutup masukan — penghuni perlu tahu alasannya.' },
      { status: 400 }
    );
  }

  const db = turso();
  if (!(await tanggapiMasukanAnonim(db, { id, status, tanggapan, oleh: user.username }))) {
    const ada = await db.execute({ sql: 'SELECT 1 FROM tr_masukan_anonim WHERE id = ?', args: [id] });
    return ada.rows.length === 0
      ? NextResponse.json({ error: 'Masukan tidak ditemukan.' }, { status: 404 })
      : NextResponse.json({ error: 'Masukan ini sudah dibatalkan, tidak bisa diubah.' }, { status: 409 });
  }

  await writeAudit({
    requestId: `masukan-anonim-${id}-${Date.now()}`,
    user,
    moduleId: 'respons-masukan-anonim',
    action: 'UPDATE',
    target: `Turso → tr_masukan_anonim (${id})`,
    newData: { id, status, tanggapan },
    durationSec: (Date.now() - t0) / 1000,
    status: 'sukses'
  });

  return NextResponse.json({ ok: true, id, status });
}
