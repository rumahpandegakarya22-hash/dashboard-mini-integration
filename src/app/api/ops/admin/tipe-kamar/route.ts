import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { redis, nsKey } from '@/lib/core/redis';
import { writeAudit } from '@/lib/core/audit';
import { normalisasiNamaTipe, parseSpesifikasi, validasiTarif } from '@/lib/tipe-kamar/susun';
import { buatTipe, hapusTipe, listTipe, ubahTipe, type InputTipe } from '@/lib/tipe-kamar/db';

/** Kelola tipe kamar (Owner): daftar, buat, ubah, hapus. Body tarif memakai kunci snake_case seperti route kamar. */

async function requireOwner() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  if (user.role !== 'owner') {
    return { error: NextResponse.json({ error: 'Hanya Owner yang bisa mengelola tipe kamar.' }, { status: 403 }) };
  }
  return { user };
}

function statusGalat(pesan: string): number {
  if (pesan === 'Nama tipe sudah dipakai.' || pesan.startsWith('Tipe masih dipakai oleh')) return 409;
  if (pesan === 'Tipe tidak ditemukan.') return 404;
  return 400;
}

const gagal = (pesan: string) => NextResponse.json({ error: pesan }, { status: statusGalat(pesan) });

async function bacaBody(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === 'object' ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const bersihkanCache = () =>
  Promise.all([
    redis.del(nsKey('master:rooms')),
    redis.del(nsKey('master:invoice-sewa')),
    redis.del(nsKey('master:invoice-dp'))
  ]);

function susunInput(body: Record<string, unknown>): { ok: true; input: InputTipe } | { ok: false; error: string } {
  const nama = normalisasiNamaTipe(String(body.nama ?? ''));
  if (!nama) return { ok: false, error: 'Nama tipe wajib diisi.' };
  const valid = validasiTarif(body);
  if (!valid.ok) return valid;
  const n = valid.nilai;
  const luas = body.luas_m2 === '' || body.luas_m2 == null ? null : Number(body.luas_m2);
  return {
    ok: true,
    input: {
      nama,
      hargaBulan: n.harga_bulan,
      harga2bulan: n.harga_2bulan,
      harga3bulan: n.harga_3bulan,
      harga6bulan: n.harga_6bulan,
      harga9bulan: n.harga_9bulan,
      hargaTahun: n.harga_tahun,
      luasM2: luas,
      fasilitas: body.fasilitas == null ? null : String(body.fasilitas),
      ukuran: String(body.ukuran ?? ''),
      kasur: String(body.kasur ?? ''),
      spesifikasi: parseSpesifikasi(body.spesifikasi),
      catatan: body.catatan == null ? null : String(body.catatan)
    }
  };
}

const idValid = (v: unknown) => {
  const id = Number(v);
  return Number.isInteger(id) && id > 0 ? id : null;
};

export async function GET() {
  const gate = await requireOwner();
  if (gate.error) return gate.error;
  return NextResponse.json({ ok: true, data: await listTipe(turso()) });
}

export async function POST(req: NextRequest) {
  const gate = await requireOwner();
  if (gate.error) return gate.error;
  const t0 = Date.now();

  const body = await bacaBody(req);
  if (!body) return NextResponse.json({ error: 'Body bukan JSON yang valid.' }, { status: 400 });

  const p = susunInput(body);
  if (!p.ok) return gagal(p.error);

  const hasil = await buatTipe(turso(), p.input);
  if (!hasil.ok) return gagal(hasil.error);

  await bersihkanCache();
  await writeAudit({
    requestId: `tipe-${Date.now()}`,
    user: gate.user!,
    moduleId: 'kelola-tipe-kamar',
    action: 'CREATE',
    target: `Turso → tipe_kamar (tipe ${p.input.nama})`,
    newData: p.input,
    durationSec: (Date.now() - t0) / 1000,
    status: 'sukses'
  });
  return NextResponse.json({ ok: true, id: hasil.id });
}

export async function PATCH(req: NextRequest) {
  const gate = await requireOwner();
  if (gate.error) return gate.error;
  const t0 = Date.now();

  const body = await bacaBody(req);
  if (!body) return NextResponse.json({ error: 'Body bukan JSON yang valid.' }, { status: 400 });
  const id = idValid(body.id);
  if (!id) return NextResponse.json({ error: 'Id tipe wajib diisi.' }, { status: 400 });

  const p = susunInput(body);
  if (!p.ok) return gagal(p.error);

  const db = turso();
  const lama = (await db.execute({ sql: 'SELECT * FROM tipe_kamar WHERE id = ?', args: [id] })).rows[0];
  const hasil = await ubahTipe(db, id, p.input);
  if (!hasil.ok) return gagal(hasil.error);

  await bersihkanCache();
  await writeAudit({
    requestId: `tipe-${Date.now()}`,
    user: gate.user!,
    moduleId: 'kelola-tipe-kamar',
    action: 'UPDATE',
    target: `Turso → tipe_kamar (tipe ${p.input.nama})`,
    oldData: lama,
    newData: p.input,
    durationSec: (Date.now() - t0) / 1000,
    status: 'sukses'
  });
  return NextResponse.json({ ok: true, kamarTerdampak: hasil.kamarTerdampak });
}

// id lewat query string: /api/ops/admin/tipe-kamar?id=3 (DELETE dengan body sering dibuang proxy).
export async function DELETE(req: NextRequest) {
  const gate = await requireOwner();
  if (gate.error) return gate.error;
  const t0 = Date.now();

  const id = idValid(req.nextUrl.searchParams.get('id'));
  if (!id) return NextResponse.json({ error: 'Id tipe wajib diisi.' }, { status: 400 });

  const db = turso();
  const lama = (await db.execute({ sql: 'SELECT * FROM tipe_kamar WHERE id = ?', args: [id] })).rows[0];
  if (!lama) return gagal('Tipe tidak ditemukan.');

  const hasil = await hapusTipe(db, id);
  if (!hasil.ok) return gagal(hasil.error);

  await bersihkanCache();
  // AuditEntry.action hanya CREATE | UPDATE; penghapusan dicatat sebagai UPDATE dengan newData null.
  await writeAudit({
    requestId: `tipe-${Date.now()}`,
    user: gate.user!,
    moduleId: 'kelola-tipe-kamar',
    action: 'UPDATE',
    target: `Turso → tipe_kamar (hapus tipe ${String(lama.nama)})`,
    oldData: lama,
    newData: null,
    durationSec: (Date.now() - t0) / 1000,
    status: 'sukses'
  });
  return NextResponse.json({ ok: true });
}
