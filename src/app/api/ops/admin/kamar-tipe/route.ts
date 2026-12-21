import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { redis, nsKey } from '@/lib/core/redis';
import { writeAudit } from '@/lib/core/audit';
import { aturTipeKamar, type PerubahanKamar } from '@/lib/tipe-kamar/db';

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

  // Bentuk lama { noKamar, tipeId } tetap didukung; bentuk massal { perubahan: [...] }.
  const daftar = Array.isArray(body.perubahan)
    ? (body.perubahan as PerubahanKamar[])
    : [{ noKamar: Number(body.noKamar), tipeId: body.tipeId == null ? null : Number(body.tipeId) }];
  if (daftar.length > 500) return NextResponse.json({ error: 'Terlalu banyak kamar dalam satu simpan.' }, { status: 400 });

  const hasil = await aturTipeKamar(turso(), daftar);
  if (!hasil.ok) {
    const status = /tidak ditemukan/.test(hasil.error) ? 404 : 400;
    return NextResponse.json({ error: hasil.error }, { status });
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
    target: `Turso → kamar (${hasil.jumlah} kamar)`,
    oldData: hasil.lama,
    newData: daftar,
    durationSec: (Date.now() - t0) / 1000,
    status: 'sukses'
  });

  return NextResponse.json({ ok: true, jumlah: hasil.jumlah });
}
