import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { redis, nsKey } from '@/lib/core/redis';
import { validasiTarif } from '@/lib/tipe-kamar/susun';
import { listTipe, ubahTipe } from '@/lib/tipe-kamar/db';
import { writeAudit } from '@/lib/core/audit';

/**
 * Kelola Harga Kamar (Owner). Tarif disimpan di tabel `tipe_kamar` (satu baris per tipe);
 * kamar menunjuk tipe lewat `tipe_id`. DP tidak disimpan: selalu 50% harga 1 bulan.
 */

async function requireOwner() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  if (user.role !== 'owner') {
    return { error: NextResponse.json({ error: 'Hanya Owner yang bisa mengubah harga kamar.' }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  const gate = await requireOwner();
  if (gate.error) return gate.error;

  const tipe = await listTipe(turso());
  const data = tipe
    .slice()
    .sort((a, b) => a.hargaBulan - b.hargaBulan)
    .map((t) => ({
      tipeId: t.id,
      tipe: t.nama,
      jumlahKamar: t.jumlahKamar,
      tidakSeragam: false,
      hargaBulan: t.hargaBulan,
      harga2bulan: t.harga2bulan,
      harga3bulan: t.harga3bulan,
      harga6bulan: t.harga6bulan,
      harga9bulan: t.harga9bulan,
      hargaTahun: t.hargaTahun,
      dp: Math.round(t.hargaBulan / 2)
    }));

  return NextResponse.json({ ok: true, data });
}

export async function PATCH(req: NextRequest) {
  const gate = await requireOwner();
  if (gate.error) return gate.error;
  const user = gate.user!;
  const t0 = Date.now();

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body bukan JSON yang valid.' }, { status: 400 });
  }

  const tipeId = Number(body.tipeId);
  if (!Number.isInteger(tipeId) || tipeId <= 0) {
    return NextResponse.json({ error: 'Tipe kamar wajib diisi.' }, { status: 400 });
  }

  // Validasi semua tarif sebelum menulis apa pun — jangan sampai separuh tersimpan.
  const valid = validasiTarif(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  const nilai = valid.nilai;

  const db = turso();
  const sebelum = await db.execute({ sql: 'SELECT * FROM tipe_kamar WHERE id = ?', args: [tipeId] });
  if (sebelum.rows.length === 0) {
    return NextResponse.json({ error: 'Tipe kamar tidak ditemukan.' }, { status: 404 });
  }
  const lama = sebelum.rows[0];
  const nama = String(lama.nama);

  const hasil = await ubahTipe(db, tipeId, {
    nama,
    hargaBulan: nilai.harga_bulan,
    harga2bulan: nilai.harga_2bulan,
    harga3bulan: nilai.harga_3bulan,
    harga6bulan: nilai.harga_6bulan,
    harga9bulan: nilai.harga_9bulan,
    hargaTahun: nilai.harga_tahun,
    luasM2: lama.luas_m2 == null ? null : Number(lama.luas_m2),
    fasilitas: lama.fasilitas == null ? null : String(lama.fasilitas)
  });
  if (!hasil.ok) return NextResponse.json({ error: hasil.error }, { status: 400 });

  // Master di-cache 5 menit — tanpa dibersihkan, harga baru tidak langsung
  // terpakai di dropdown & preview invoice.
  await Promise.all([
    redis.del(nsKey('master:rooms')),
    redis.del(nsKey('master:invoice-sewa')),
    redis.del(nsKey('master:invoice-dp'))
  ]);

  await writeAudit({
    requestId: `harga-${Date.now()}`,
    user,
    moduleId: 'kelola-harga-kamar',
    action: 'UPDATE',
    target: `Turso → tipe_kamar (tipe ${nama})`,
    oldData: lama,
    newData: nilai,
    durationSec: (Date.now() - t0) / 1000,
    status: 'sukses'
  });

  return NextResponse.json({
    ok: true,
    tipe: nama,
    kamarTerdampak: hasil.kamarTerdampak,
    dp: Math.round(nilai.harga_bulan / 2)
  });
}
