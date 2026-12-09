import { NextRequest, NextResponse } from 'next/server';
import { turso } from '@/lib/core/turso';
import { hariIniIso } from '@/lib/format-tanggal';
import { cronDiizinkan } from '@/lib/laporan-bulanan/cron';
import { jalankanPengingat, kirimTelegram } from '@/lib/pengingat/telegram';
import { jalankanPengingatKri } from '@/lib/kri/pengingat';
import { jalankanBeruntun } from '@/lib/kri/cron';

// Dipanggil Vercel Cron (vercel.json). Cadangan: n8n memanggil URL yang sama dengan header Authorization.
// Satu panggilan menjalankan pengingat tagihan lalu pengingat KRI perawatan; pesannya terpisah.
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!cronDiizinkan(req.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Tidak diizinkan.' }, { status: 401 });
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID belum diset.' }, { status: 500 });
  }

  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const asal = domain ? `https://${domain}` : req.nextUrl.origin;
  const kirim = (teks: string) => kirimTelegram(token, chatId, teks);
  const hariIni = hariIniIso();

  const { hasil, gagal } = await jalankanBeruntun({
    tagihan: () => jalankanPengingat(turso(), kirim, hariIni, `${asal}/ops`),
    kri: () => jalankanPengingatKri(turso(), kirim, hariIni, `${asal}/ops/admin/risiko-perawatan`)
  });
  // 500 agar eksekusi cron tercatat gagal; hasil per proses tetap dikembalikan.
  return NextResponse.json(hasil, { status: gagal ? 500 : 200 });
}
