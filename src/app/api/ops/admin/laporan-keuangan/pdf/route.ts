import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { htmlLaporanKeuangan, jenisKeuangan, KHUSUS_KEUANGAN, type JenisKeuangan } from '@/lib/laporan/render';
import { isFinance } from '@/lib/core/roles';
import { htmlKePdf } from '@/lib/invoice/pdf';
import { MEREK } from '@/config/merek';
import { bolehBuatPdf } from '@/lib/core/redis';

const ALLOWED = new Set(['owner', 'admin', 'finance', 'sales']);

/** Regenerate PDF laporan on-demand dari Turso (tidak tergantung arsip Drive).
 *  Dipakai tombol "Unduh PDF" di riwayat laporan. */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  if (!ALLOWED.has(user.role)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const periode = req.nextUrl.searchParams.get('periode') ?? '';
  const jenis = req.nextUrl.searchParams.get('jenis') ?? '';
  if (!/^\d{4}-\d{2}$/.test(periode)) {
    return NextResponse.json({ error: 'Format periode tidak valid.' }, { status: 400 });
  }
  if (!(jenisKeuangan() as string[]).includes(jenis)) {
    return NextResponse.json({ error: 'Jenis laporan tidak valid.' }, { status: 400 });
  }
  if (KHUSUS_KEUANGAN.has(jenis) && !isFinance(user.role)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!(await bolehBuatPdf(user.id))) return NextResponse.json({ error: 'Terlalu banyak permintaan. Tunggu beberapa menit.' }, { status: 429 });

  const [yearStr, monthStr] = periode.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const dari = `${periode}-01`;
  const sampai = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  const html = await htmlLaporanKeuangan(jenis as JenisKeuangan, { kode: periode, dari, sampai }, user.name);

  const pdf = await htmlKePdf(html);
  const mm = String(month).padStart(2, '0');
  const yy = String(year).slice(-2);
  const namaFile = `${mm}${yy}-${jenis}-${MEREK.nama}.pdf`;

  return new NextResponse(new Uint8Array(pdf), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${namaFile}"`,
      'Cache-Control': 'no-store',
    },
  });
}
