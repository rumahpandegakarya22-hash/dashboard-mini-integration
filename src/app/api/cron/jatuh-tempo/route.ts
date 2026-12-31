import { NextRequest, NextResponse } from 'next/server';
import { turso } from '@/lib/core/turso';
import { hariIniIso } from '@/lib/format-tanggal';
import { cronDiizinkan } from '@/lib/laporan-bulanan/cron';
import { jalankanJatuhTempo } from '@/lib/pengingat/jatuh-tempo';
import { kirimTelegram } from '@/lib/pengingat/telegram';
import { pesanAman } from '@/lib/core/galat';

// Vercel Cron (vercel.json), 01:00 UTC = 08:00 WIB. Pengganti workflow n8n "Jatuh Tempo Sewa".
// Jendela hari ke depan dari env JATUH_TEMPO_HARI (bawaan 7).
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
  const hari = Number(process.env.JATUH_TEMPO_HARI ?? 7);
  if (!Number.isInteger(hari) || hari < 0 || hari > 60) {
    return NextResponse.json({ error: 'JATUH_TEMPO_HARI harus bilangan bulat 0-60.' }, { status: 500 });
  }
  try {
    const hasil = await jalankanJatuhTempo(turso(), (teks) => kirimTelegram(token, chatId, teks), hariIniIso(), hari);
    return NextResponse.json(hasil);
  } catch (e) {
    return NextResponse.json({ error: pesanAman(e, 'Gagal.') }, { status: 500 });
  }
}
