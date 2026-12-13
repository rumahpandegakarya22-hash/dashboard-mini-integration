import { NextRequest, NextResponse } from 'next/server';
import { cronDiizinkan } from '@/lib/laporan-bulanan/cron';
import { turso } from '@/lib/core/turso';
import { getConfig, setConfig } from '@/lib/app-config';
import { kirimTelegram } from '@/lib/pengingat/telegram';
import { terapkanRetensi, umurJam } from '@/lib/privasi/retensi';
import { penghuniKedaluwarsa } from '@/lib/privasi/penghuni';
import { MEREK } from '@/config/merek';

export const dynamic = 'force-dynamic';

const BATAS_BACKUP_JAM = 8 * 24; // backup mingguan

/** Harian: terapkan retensi, cek backup masih segar, kabari Telegram bila ada yang perlu tindakan. */
export async function GET(req: NextRequest) {
  if (!cronDiizinkan(req.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Tidak diizinkan.' }, { status: 401 });
  }
  const masalah: string[] = [];

  const umur = umurJam(await getConfig('backup_terakhir'));
  if (umur === null) masalah.push('Backup belum pernah berhasil.');
  else if (umur > BATAS_BACKUP_JAM) masalah.push(`Backup terakhir ${Math.round(umur)} jam lalu (batas ${BATAS_BACKUP_JAM}).`);

  let retensi: Awaited<ReturnType<typeof terapkanRetensi>> | null = null;
  try {
    retensi = await terapkanRetensi(turso());
    const kedaluwarsa = await penghuniKedaluwarsa(turso());
    if (kedaluwarsa.length) masalah.push(`${kedaluwarsa.length} penghuni melewati masa simpan; jalankan: npx tsx scripts/hak-data.ts kedaluwarsa`);
  } catch (e) {
    console.error('[pantau] retensi gagal:', e);
    masalah.push('Retensi data gagal dijalankan.');
  }

  await setConfig('pantau_terakhir', new Date().toISOString(), 'cron pantau').catch(() => {});

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (masalah.length && token && chatId) {
    await kirimTelegram(token, chatId, `⚠️ ${MEREK.nama}\n${masalah.join('\n')}`).catch((e) => console.error('[pantau] telegram gagal:', e));
  }
  return NextResponse.json({ ok: masalah.length === 0, masalah, retensi }, { status: masalah.length ? 500 : 200 });
}
