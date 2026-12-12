import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { checkinBooking } from '@/lib/checkin';

const ALLOWED_ROLES = ['owner', 'admin'] as const;

function canAccess(role: string): boolean {
  return (ALLOWED_ROLES as readonly string[]).includes(role);
}

export async function GET() {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) {
    return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  }

  const result = await turso().execute({
    sql: `SELECT b.no_booking, COALESCE(NULLIF(b.id_penghuni, ''), b.no_booking) AS id_penghuni,
                 b.nama_penyewa, b.kamar_no, b.tgl_masuk,
                 b.no_hp, b.status_booking,
                 kk.id as kk_id, kk.status_checkin
          FROM booking b
          LEFT JOIN kondisi_kamar kk ON kk.id = (
            SELECT MAX(k2.id) FROM kondisi_kamar k2
            WHERE k2.id_penghuni = COALESCE(NULLIF(b.id_penghuni, ''), b.no_booking))
          WHERE b.status_booking IN ('Pending', 'Konfirmasi')
          ORDER BY b.tgl_masuk ASC`,
    args: [],
  });

  return NextResponse.json({ data: result.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) {
    return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  }

  const body = await req.json() as { no_booking?: string };
  const { no_booking } = body;
  if (!no_booking) {
    return NextResponse.json({ error: 'no_booking wajib diisi' }, { status: 400 });
  }

  const hasil = await checkinBooking(no_booking);
  if (!hasil.ok) return NextResponse.json({ error: hasil.error }, { status: hasil.status });
  return NextResponse.json({ ok: true, warning: hasil.warning });
}
