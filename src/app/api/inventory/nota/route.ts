import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hariIniIso } from '@/lib/format-tanggal';
import { turso } from '@/lib/core/turso';
import { getInventoryClient } from '@/lib/dashboard/inventory';
import { requireInventoryAuth, requireOwner, isResponse } from '@/lib/inventory-api-guard';
import { listMaterials } from '@/lib/inventory-admin';
import { simpanNota } from '@/lib/inventory-nota';
import { sinkronBilaAktif } from '@/lib/akuntansi/sinkron';
import { alatBelumLengkap } from '@/lib/akuntansi/susut';
import { AkuntansiError } from '@/lib/akuntansi/posting';
import { bukuBaru } from '@/lib/laporan/sumber';

const jumlah = z.number().positive().max(1_000_000);
const total = z.number().int().positive().max(1_000_000_000);
const skema = z.object({
  id: z.string().uuid(),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalNota: total,
  lampiranId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/),
  baris: z.array(z.union([
    z.object({ materialId: z.number().int().positive(), jumlah, total }),
    z.object({ alat: z.object({ id: z.number().int().positive().optional(), nama: z.string().trim().min(1).max(100), umurBulan: z.number().int().min(1).max(600) }), jumlah: z.literal(1), total })
  ])).min(1).max(50)
});

export async function GET() {
  const a = await requireInventoryAuth();
  if (isResponse(a)) return a;
  if (!bukuBaru()) return NextResponse.json({ bukuBaru: false });
  try {
    const materials = (await listMaterials()).map((m) => ({ id: m.id, name: m.name, unit: m.unit }));
    return NextResponse.json({ bukuBaru: true, materials, alat: await alatBelumLengkap(getInventoryClient()) });
  } catch (e) {
    console.error('[api/inventory/nota] GET:', (e as Error)?.message);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const a = await requireInventoryAuth();
  if (isResponse(a)) return a;
  const forbidden = requireOwner(a);
  if (forbidden) return forbidden;
  if (!bukuBaru()) return NextResponse.json({ error: 'Nota pembelian belum diaktifkan.' }, { status: 409 });
  const b = skema.safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: 'Isian nota belum lengkap.' }, { status: 400 });
  if (b.data.tanggal > hariIniIso()) return NextResponse.json({ error: 'Tanggal tidak boleh di masa depan.' }, { status: 400 });
  try {
    // Nota sebelum tanggal mulai tidak akan pernah dijurnal, jadi ditolak di sini.
    const mulai = String((await turso().execute("SELECT value FROM app_config WHERE key = 'inventory_mulai'")).rows[0]?.value ?? '');
    if (!mulai) return NextResponse.json({ error: 'Tanggal mulai pencatatan inventory belum diatur.' }, { status: 409 });
    if (b.data.tanggal < mulai) return NextResponse.json({ error: `Tanggal nota tidak boleh sebelum ${mulai}.` }, { status: 400 });
    const hasil = await simpanNota(getInventoryClient(), { ...b.data, oleh: a.user.username });
    await sinkronBilaAktif(a.user.username);
    return NextResponse.json({ success: true, ...hasil });
  } catch (e) {
    if (e instanceof AkuntansiError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error('[api/inventory/nota] POST:', (e as Error)?.message);
    return NextResponse.json({ error: 'Gagal menyimpan nota.' }, { status: 500 });
  }
}
