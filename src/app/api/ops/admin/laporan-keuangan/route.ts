import { NextRequest, NextResponse } from 'next/server';
import { bilaSudahDiganti } from '@/lib/modules/sudah-diganti';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { getPenerimaLaporan } from '@/lib/app-config';
import { htmlLaporanKeuangan, jenisKeuangan, KHUSUS_KEUANGAN, type JenisKeuangan } from '@/lib/laporan/render';
import { isFinance } from '@/lib/core/roles';
import { htmlKePdf } from '@/lib/invoice/pdf';
import { arsipkanLaporan } from '@/lib/invoice/arsip';
import { kirimEmail } from '@/lib/core/email';
import { MEREK } from '@/config/merek';
import { bolehBuatPdf } from '@/lib/core/redis';

const ALLOWED = new Set(['owner', 'admin', 'finance', 'sales']);

async function requireAccess() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  if (!ALLOWED.has(user.role)) {
    return { error: NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  { const mati = bilaSudahDiganti(); if (mati) return mati; }
  const gate = await requireAccess();
  if (gate.error) return gate.error;

  const jenis = jenisKeuangan().filter((j) => !KHUSUS_KEUANGAN.has(j) || isFinance(gate.user!.role));
  const riwayatRes = await turso().execute({ sql: `SELECT * FROM laporan_riwayat WHERE jenis IN (${jenis.map(() => '?').join(',')}) ORDER BY created_at DESC LIMIT 50`, args: jenis });
  return NextResponse.json({ riwayat: riwayatRes.rows });
}

export async function POST(req: NextRequest) {
  { const mati = bilaSudahDiganti(); if (mati) return mati; }
  const gate = await requireAccess();
  if (gate.error) return gate.error;
  if (!(await bolehBuatPdf(gate.user!.id))) return NextResponse.json({ error: 'Terlalu banyak permintaan. Tunggu beberapa menit.' }, { status: 429 });

  const body = await req.json() as {
    periode: string;
    jenis: JenisKeuangan;
  };

  const { periode, jenis } = body;
  if (!periode || !jenis) {
    return NextResponse.json({ error: 'periode dan jenis wajib diisi.' }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}$/.test(periode)) {
    return NextResponse.json({ error: 'Format periode tidak valid. Gunakan YYYY-MM.' }, { status: 400 });
  }
  if (!jenisKeuangan().includes(jenis)) {
    return NextResponse.json({ error: 'Jenis laporan tidak valid.' }, { status: 400 });
  }
  if (KHUSUS_KEUANGAN.has(jenis) && !isFinance(gate.user!.role)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const [yearStr, monthStr] = periode.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const dari = `${periode}-01`;
  const sampai = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  let html: string;
  try {
    html = await htmlLaporanKeuangan(jenis, { kode: periode, dari, sampai }, gate.user!.name);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: `Gagal query data: ${msg}` }, { status: 500 });
  }

  let pdf: Buffer;
  try {
    pdf = await htmlKePdf(html);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: `Gagal generate PDF: ${msg}` }, { status: 500 });
  }

  const mm = String(month).padStart(2, '0');
  const yy = String(year).slice(-2);
  const namaFile = `${mm}${yy}-${jenis}-${MEREK.nama}.pdf`;

  // Best-effort: Drive gagal tidak throw ke user
  const driveUrl = await arsipkanLaporan(namaFile, pdf);

  // Best-effort: email
  const targetEmail = await getPenerimaLaporan();
  if (targetEmail.length > 0) {
    try {
      await kirimEmail({
        to: targetEmail,
        subject: `Laporan ${namaFile}`,
        html: '<p>Terlampir laporan keuangan.</p>',
        lampiran: [{ namaFile, mime: 'application/pdf', isi: pdf }],
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[laporan] gagal kirim email:', msg);
    }
  }

  await turso().execute({
    sql: 'INSERT INTO laporan_riwayat (periode, jenis, nama_file, drive_url, dibuat_oleh) VALUES (?, ?, ?, ?, ?)',
    args: [periode, jenis, namaFile, driveUrl ?? null, gate.user!.name],
  });

  return NextResponse.json({ ok: true, namaFile, driveUrl });
}
