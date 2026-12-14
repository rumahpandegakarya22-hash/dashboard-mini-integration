import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { turso } from '@/lib/core/turso';
import { writeAudit } from '@/lib/core/audit';
import { hariIniIso } from '@/lib/format-tanggal';
import { listAkun } from '@/lib/akuntansi/akun';
import { jurnalUmum } from '@/lib/akuntansi/buku';
import { balasanGalat, jagaKeuangan, TANGGAL } from '@/lib/akuntansi/http';
import { skemaTransaksi } from '@/lib/akuntansi/jenis';
import { AkuntansiError, batalkanTransaksi, catatTransaksi } from '@/lib/akuntansi/posting';

const skemaSimpan = z.object({
  id: z.string().uuid(),
  tanggal: z.string().regex(TANGGAL),
  keterangan: z.string().trim().min(1).max(300),
  // fileId dari /api/ops/upload (R2 atau Drive), bukan URL bebas.
  lampiranId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/),
  input: skemaTransaksi,
  tetapSimpan: z.boolean().optional()
});
const skemaBatal = z.object({ aksi: z.literal('batalkan'), id: z.string().min(1).max(200), alasan: z.string().trim().min(1).max(300) });

export async function GET(req: NextRequest) {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  const dari = req.nextUrl.searchParams.get('dari') ?? '';
  const sampai = req.nextUrl.searchParams.get('sampai') ?? '';
  if (!TANGGAL.test(dari) || !TANGGAL.test(sampai)) return NextResponse.json({ error: 'Rentang tanggal tidak valid.' }, { status: 400 });
  try {
    const db = turso();
    return NextResponse.json({ transaksi: await jurnalUmum(db, { dari, sampai }), akun: await listAkun(db) });
  } catch (e) {
    return balasanGalat(e);
  }
}

export async function POST(req: NextRequest) {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  const body = await req.json().catch(() => null);
  const batal = body?.aksi === 'batalkan';
  const p = (batal ? skemaBatal : skemaSimpan).safeParse(body);
  if (!p.success) return NextResponse.json({ error: 'Isian belum lengkap atau tidak sesuai.', kode: 'INVALID' }, { status: 400 });
  const audit = { user, moduleId: 'keuangan', target: 'Turso → akt_transaksi', status: 'sukses' as const };
  try {
    const hariIni = hariIniIso();
    if ('aksi' in p.data) {
      const { idPembalik } = await batalkanTransaksi(turso(), p.data.id, { alasan: p.data.alasan, oleh: user.username, hariIni, bolehSaldoAwal: user.role === 'owner' });
      await writeAudit({ ...audit, requestId: idPembalik, action: 'UPDATE', newData: p.data });
      return NextResponse.json({ id: idPembalik });
    }
    const { input, ...meta } = p.data;
    if (input.jenis === 'saldo_awal' && user.role !== 'owner') {
      return NextResponse.json({ error: 'Saldo awal hanya bisa dicatat Owner.' }, { status: 403 });
    }
    const hasil = await catatTransaksi(turso(), input, { ...meta, oleh: user.username, hariIni });
    if (!hasil.sudahAda) await writeAudit({ ...audit, requestId: hasil.id, action: 'CREATE', newData: p.data });
    return NextResponse.json({ id: hasil.id });
  } catch (e) {
    if (!(e instanceof AkuntansiError)) await writeAudit({ ...audit, requestId: p.data.id, action: 'CREATE', status: 'gagal', error: String(e) });
    return balasanGalat(e);
  }
}
