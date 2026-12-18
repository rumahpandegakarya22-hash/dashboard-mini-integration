import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBi } from '@/lib/bi/api-guard';
import { biDb } from '@/lib/bi/db';
import { ambilLokasi } from '@/lib/bi/lokasi';
import { daftarPeristiwa, hapusPeristiwa, JENIS_PERISTIWA, tambahPeristiwa } from '@/lib/bi/evaluasi/peristiwa';
import { writeAudit } from '@/lib/core/audit';
import type { DashboardSessionUser } from '@/lib/core/auth';

/** Catatan peristiwa harga (renovasi, promosi, dst.) — khusus Owner. GET ?lokasi= · POST · DELETE ?id= */
export const dynamic = 'force-dynamic';

const galat = (error: string, status: number) => NextResponse.json({ error }, { status });
const audit = (u: DashboardSessionUser, action: 'CREATE' | 'UPDATE', row: number, newData: unknown) =>
  writeAudit({ requestId: crypto.randomUUID(), user: { username: u.username, role: u.role }, moduleId: 'bi-peristiwa', action, target: 'BI → peristiwa_harga', row, newData, status: 'sukses' });
const gagalServer = (e: unknown) => { console.error('[api/bi/peristiwa]', e); return galat('Terjadi kesalahan pada server.', 500); };

const skema = z.object({
  lokasi: z.string().max(20),
  tanggal: z.string().max(10),
  jenis: z.enum(JENIS_PERISTIWA),
  catatan: z.string().max(300)
}).strict();

async function kunci(id: string | null): Promise<number | null> {
  return (await ambilLokasi(biDb())).find((l) => l.locationId === id)?.locationKey ?? null;
}

export async function GET(req: NextRequest) {
  try {
    const g = await requireBi();
    if (!g.ok) return g.res;
    const k = await kunci(req.nextUrl.searchParams.get('lokasi'));
    if (k === null) return galat('Lokasi tidak dikenal.', 400);
    return NextResponse.json({ peristiwa: await daftarPeristiwa(biDb(), k) });
  } catch (e) { return gagalServer(e); }
}

export async function POST(req: NextRequest) {
  try {
    const g = await requireBi();
    if (!g.ok) return g.res;
    const teks = await req.text().catch(() => '');
    if (teks.length > 4096) return galat('Data terlalu besar.', 413);
    let body: unknown;
    try { body = JSON.parse(teks); } catch { return galat('Data tidak valid.', 400); }
    const v = skema.safeParse(body);
    if (!v.success) return galat('Data tidak valid.', 400);
    const k = await kunci(v.data.lokasi);
    if (k === null) return galat('Lokasi tidak dikenal.', 400);
    try {
      const id = await tambahPeristiwa(biDb(), { locationKey: k, tanggal: v.data.tanggal, jenis: v.data.jenis, catatan: v.data.catatan, oleh: g.user.username });
      await audit(g.user, 'CREATE', id, { jenis: v.data.jenis, tanggal: v.data.tanggal });
      return NextResponse.json({ id });
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      if (/^(Tanggal|Jenis|Catatan|Lokasi)/.test(m)) return galat(m, 400);
      throw e;
    }
  } catch (e) { return gagalServer(e); }
}

export async function DELETE(req: NextRequest) {
  try {
    const g = await requireBi();
    if (!g.ok) return g.res;
    const id = Number(req.nextUrl.searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) return galat('Data tidak valid.', 400);
    try {
      await hapusPeristiwa(biDb(), id, g.user.username);
    } catch (e) {
      if (e instanceof Error && e.message === 'Peristiwa tidak ditemukan.') return galat(e.message, 404);
      throw e;
    }
    await audit(g.user, 'UPDATE', id, { dihapus: true });
    return NextResponse.json({ ok: true });
  } catch (e) { return gagalServer(e); }
}
