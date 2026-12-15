import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { turso } from '@/lib/core/turso';
import { writeAudit } from '@/lib/core/audit';
import { hariIniIso } from '@/lib/format-tanggal';
import { getInventoryClient, isInventoryConfigured } from '@/lib/dashboard/inventory';
import { balasanGalat, jagaKeuangan, TANGGAL } from '@/lib/akuntansi/http';
import { saldoAkun } from '@/lib/akuntansi/posting';
import { akhirBulan, bukaKunci, kunci, penyesuaian, PERIODE, periksaTutup, rekonsiliasi } from '@/lib/akuntansi/tutup';
import { bukuBaru } from '@/lib/laporan/sumber';

const periode = z.string().regex(PERIODE);
const baris = z.object({ akun: z.number().int(), debit: z.number().int().min(0), kredit: z.number().int().min(0) });
const skema = z.discriminatedUnion('aksi', [
  z.object({ aksi: z.literal('rekonsiliasi'), periode, akun: z.number().int(), saldoNyata: z.number().int().min(0), catatan: z.string().trim().max(300).optional() }),
  z.object({
    aksi: z.literal('penyesuaian'), id: z.string().uuid(), tanggal: z.string().regex(TANGGAL), baris: z.array(baris).min(2).max(20),
    alasan: z.string().trim().min(1).max(300), lampiranId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/)
  }),
  z.object({ aksi: z.literal('kunci'), periode }),
  z.object({ aksi: z.literal('buka'), periode, alasan: z.string().trim().min(1).max(300) })
]);

const jaga = async () => {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  return bukuBaru() ? user : NextResponse.json({ error: 'Tutup bulan belum diaktifkan.' }, { status: 409 });
};
const inventory = () => (isInventoryConfigured() ? getInventoryClient() : null);

export async function GET(req: NextRequest) {
  const user = await jaga();
  if (user instanceof NextResponse) return user;
  const p = req.nextUrl.searchParams.get('periode') ?? '';
  if (!PERIODE.test(p)) return NextResponse.json({ error: 'Periode tidak valid.' }, { status: 400 });
  try {
    const db = turso();
    const akhir = akhirBulan(p);
    const kas = (await db.execute({
      sql: `SELECT a.kode, a.nama, r.saldo_nyata FROM akt_akun a LEFT JOIN akt_rekonsiliasi r ON r.akun_kode = a.kode AND r.periode = ?
            WHERE a.kas_bank = 1 ORDER BY a.kode`,
      args: [p]
    })).rows;
    const akunKas = await Promise.all(kas.map(async (r) => ({
      kode: Number(r.kode), nama: String(r.nama), saldoBuku: await saldoAkun(db, Number(r.kode), akhir),
      saldoNyata: r.saldo_nyata == null ? null : Number(r.saldo_nyata)
    })));
    const terkunciAkhir = String((await db.execute('SELECT MAX(periode) AS p FROM akt_periode_tutup')).rows[0].p ?? '');
    const terkunci = (await db.execute({ sql: 'SELECT 1 FROM akt_periode_tutup WHERE periode = ?', args: [p] })).rows.length > 0;
    return NextResponse.json({
      akunKas,
      piutang: await saldoAkun(db, 1003, akhir),
      utang: await saldoAkun(db, 2001, akhir),
      penghalang: terkunci ? [] : await periksaTutup(db, inventory(), p, hariIniIso()),
      terkunci,
      bolehBuka: user.role === 'owner' && terkunciAkhir === p,
      akhir
    });
  } catch (e) {
    return balasanGalat(e);
  }
}

export async function POST(req: NextRequest) {
  const user = await jaga();
  if (user instanceof NextResponse) return user;
  const b = skema.safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: 'Isian belum lengkap.' }, { status: 400 });
  const d = b.data;
  if (d.aksi === 'buka' && user.role !== 'owner') return NextResponse.json({ error: 'Buka kunci hanya Owner.' }, { status: 403 });
  try {
    const db = turso();
    const oleh = user.username;
    if (d.aksi === 'rekonsiliasi') await rekonsiliasi(db, { ...d, oleh });
    else if (d.aksi === 'penyesuaian') await penyesuaian(db, { ...d, oleh, hariIni: hariIniIso() });
    else if (d.aksi === 'kunci') await kunci(db, inventory(), { periode: d.periode, oleh, hariIni: hariIniIso() });
    else await bukaKunci(db, d);
    await writeAudit({
      user, moduleId: 'keuangan', target: `Turso → tutup bulan (${d.aksi})`, status: 'sukses', action: d.aksi === 'buka' ? 'UPDATE' : 'CREATE',
      requestId: d.aksi === 'penyesuaian' ? d.id : d.periode, newData: d
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    return balasanGalat(e);
  }
}
