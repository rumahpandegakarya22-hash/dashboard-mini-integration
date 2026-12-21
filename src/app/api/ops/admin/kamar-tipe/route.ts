import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { redis, nsKey } from '@/lib/core/redis';
import { writeAudit } from '@/lib/core/audit';

/** Atur tipe tiap kamar (Owner). Kolom teks `tipe_kamar` ikut diselaraskan dengan nama tipe. */

async function requireOwner() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  if (user.role !== 'owner') {
    return { error: NextResponse.json({ error: 'Hanya Owner yang bisa mengatur tipe kamar.' }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  const gate = await requireOwner();
  if (gate.error) return gate.error;

  const r = await turso().execute('SELECT no_kamar, tipe_id FROM kamar ORDER BY no_kamar');
  const data = r.rows.map((x) => ({
    noKamar: Number(x.no_kamar),
    tipeId: x.tipe_id == null ? null : Number(x.tipe_id)
  }));
  return NextResponse.json({ ok: true, data });
}

export async function PATCH(req: NextRequest) {
  const gate = await requireOwner();
  if (gate.error) return gate.error;
  const t0 = Date.now();

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body bukan JSON yang valid.' }, { status: 400 });
  }

  const noKamar = Number(body.noKamar);
  if (!Number.isInteger(noKamar) || noKamar <= 0) {
    return NextResponse.json({ error: 'Nomor kamar wajib diisi.' }, { status: 400 });
  }
  const tipeId = body.tipeId == null ? null : Number(body.tipeId);
  if (tipeId !== null && (!Number.isInteger(tipeId) || tipeId <= 0)) {
    return NextResponse.json({ error: 'Tipe kamar tidak valid.' }, { status: 400 });
  }

  const db = turso();
  let nama: string | null = null;
  if (tipeId !== null) {
    const t = await db.execute({ sql: 'SELECT nama FROM tipe_kamar WHERE id = ?', args: [tipeId] });
    if (t.rows.length === 0) {
      return NextResponse.json({ error: 'Tipe kamar tidak ditemukan.' }, { status: 404 });
    }
    nama = String(t.rows[0].nama);
  }

  const lama = (await db.execute({ sql: 'SELECT tipe_id, tipe_kamar FROM kamar WHERE no_kamar = ?', args: [noKamar] })).rows[0];

  const [hasil] = await db.batch(
    [{ sql: 'UPDATE kamar SET tipe_id = ?, tipe_kamar = ? WHERE no_kamar = ?', args: [tipeId, nama, noKamar] }],
    'write'
  );
  if (hasil.rowsAffected === 0) {
    return NextResponse.json({ error: 'Kamar tidak ditemukan.' }, { status: 404 });
  }

  await Promise.all([
    redis.del(nsKey('master:rooms')),
    redis.del(nsKey('master:invoice-sewa')),
    redis.del(nsKey('master:invoice-dp'))
  ]);

  await writeAudit({
    requestId: `kamar-tipe-${Date.now()}`,
    user: gate.user!,
    moduleId: 'kelola-tipe-kamar',
    action: 'UPDATE',
    target: `Turso → kamar (no ${noKamar})`,
    oldData: lama,
    newData: { tipe_id: tipeId, tipe_kamar: nama },
    durationSec: (Date.now() - t0) / 1000,
    status: 'sukses'
  });

  return NextResponse.json({ ok: true });
}
