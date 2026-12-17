import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireBi } from '@/lib/bi/api-guard';
import { biDb } from '@/lib/bi/db';
import { ambilLokasi, bacaPilihan } from '@/lib/bi/lokasi';
import { ambilAngkaAwal } from '@/lib/bi/kelayakan/angka-awal';
import { parseInput, parseSpek } from '@/lib/bi/kelayakan/skema';
import { daftarSkenario, hapusSkenario, simpanSkenario } from '@/lib/bi/kelayakan/simpan';
import { writeAudit } from '@/lib/core/audit';
import type { DashboardSessionUser } from '@/lib/core/auth';

/** Studi Kelayakan — khusus Owner. GET ?lokasi= daftar · POST buat · POST ?angka-awal=<id> · PUT ubah atau {id, hapus: true}. */
export const dynamic = 'force-dynamic';

const MAKS_BODY = 65_536;
const galat = (error: string, status: number) => NextResponse.json({ error }, { status });

async function bacaBody(req: NextRequest): Promise<{ ok: true; body: unknown } | { ok: false; res: NextResponse }> {
  if (Number(req.headers.get('content-length') || 0) > MAKS_BODY) return { ok: false, res: galat('Data terlalu besar.', 413) };
  const teks = await req.text().catch(() => '');
  if (teks.length > MAKS_BODY) return { ok: false, res: galat('Data terlalu besar.', 413) };
  try {
    return { ok: true, body: JSON.parse(teks) };
  } catch {
    return { ok: false, res: galat('Data tidak valid.', 400) };
  }
}

const audit = (u: DashboardSessionUser, action: 'CREATE' | 'UPDATE', row: number, newData: unknown) =>
  writeAudit({ requestId: crypto.randomUUID(), user: { username: u.username, role: u.role }, moduleId: 'bi-kelayakan', action, target: 'BI → skenario (kelayakan)', row, newData, status: 'sukses' });

const gagalServer = (e: unknown) => {
  console.error('[api/bi/kelayakan]', e);
  return galat('Terjadi kesalahan pada server.', 500);
};

const skemaSimpan = z.object({
  id: z.number().int().positive().optional(),
  nama: z.string().trim().min(1).max(80),
  lokasi: z.string().max(20).nullable().optional(),
  input: z.unknown(),
  spekMc: z.unknown().optional()
}).strict();
const skemaHapus = z.object({ id: z.number().int().positive(), hapus: z.literal(true) }).strict();

async function kunciLokasi(id: string | null | undefined): Promise<number | null | 'tidak-ada'> {
  if (!id) return null;
  const l = (await ambilLokasi(biDb())).find((x) => x.locationId === id);
  return l ? l.locationKey : 'tidak-ada';
}

export async function GET(req: NextRequest) {
  try {
    const g = await requireBi();
    if (!g.ok) return g.res;
    const db = biDb();
    const daftar = await ambilLokasi(db);
    const p = bacaPilihan(req.nextUrl.searchParams.get('lokasi') ?? undefined, daftar);
    return NextResponse.json({ skenario: await daftarSkenario(db, p.mode === 'satu' ? p.lokasi.locationKey : null) });
  } catch (e) {
    return gagalServer(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const g = await requireBi();
    if (!g.ok) return g.res;

    const angkaAwal = req.nextUrl.searchParams.get('angka-awal');
    if (angkaAwal !== null) {
      const k = await kunciLokasi(angkaAwal);
      if (k === null || k === 'tidak-ada') return galat('Lokasi tidak dikenal.', 400);
      return NextResponse.json({ angkaAwal: await ambilAngkaAwal(biDb(), k) });
    }

    const b = await bacaBody(req);
    if (!b.ok) return b.res;
    const v = skemaSimpan.safeParse(b.body);
    if (!v.success || v.data.id !== undefined) return galat('Data tidak valid.', 400);
    const input = parseInput(v.data.input);
    if (!input.ok) return galat(`Data tidak valid: ${input.error}`, 400);
    const spek = parseSpek(v.data.spekMc ?? []);
    if (!spek.ok) return galat(spek.error, 400);
    const lokasi = await kunciLokasi(v.data.lokasi);
    if (lokasi === 'tidak-ada') return galat('Lokasi tidak dikenal.', 400);

    try {
      const r = await simpanSkenario(biDb(), { nama: v.data.nama, locationKey: lokasi, input: input.data, spekMc: spek.data, oleh: g.user.username });
      await audit(g.user, 'CREATE', r.id, { nama: v.data.nama });
      return NextResponse.json(r);
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Maksimal')) return galat(e.message, 409);
      throw e;
    }
  } catch (e) {
    return gagalServer(e);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const g = await requireBi();
    if (!g.ok) return g.res;
    const b = await bacaBody(req);
    if (!b.ok) return b.res;

    const hapus = skemaHapus.safeParse(b.body);
    if (hapus.success) {
      try {
        await hapusSkenario(biDb(), hapus.data.id, g.user.username);
      } catch {
        return galat('Skenario tidak ditemukan.', 404);
      }
      await audit(g.user, 'UPDATE', hapus.data.id, { dihapus: true });
      return NextResponse.json({ ok: true });
    }

    const v = skemaSimpan.safeParse(b.body);
    if (!v.success || v.data.id === undefined) return galat('Data tidak valid.', 400);
    const input = parseInput(v.data.input);
    if (!input.ok) return galat(`Data tidak valid: ${input.error}`, 400);
    const spek = parseSpek(v.data.spekMc ?? []);
    if (!spek.ok) return galat(spek.error, 400);
    const lokasi = v.data.lokasi === undefined ? undefined : await kunciLokasi(v.data.lokasi);
    if (lokasi === 'tidak-ada') return galat('Lokasi tidak dikenal.', 400);
    try {
      const r = await simpanSkenario(biDb(), { id: v.data.id, nama: v.data.nama, locationKey: lokasi, input: input.data, spekMc: spek.data, oleh: g.user.username });
      await audit(g.user, 'UPDATE', r.id, { nama: v.data.nama });
      return NextResponse.json(r);
    } catch (e) {
      if (e instanceof Error && e.message === 'Skenario tidak ditemukan.') return galat(e.message, 404);
      throw e;
    }
  } catch (e) {
    return gagalServer(e);
  }
}
