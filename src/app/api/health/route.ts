import { NextResponse } from 'next/server';
import { turso } from '@/lib/core/turso';
import { redis } from '@/lib/core/redis';

export const dynamic = 'force-dynamic';

async function periksa() {
  const [db, kv] = await Promise.allSettled([turso().execute('SELECT 1'), redis.ping()]);
  const ok = db.status === 'fulfilled' && kv.status === 'fulfilled';
  if (!ok) console.error('[health]', db.status === 'rejected' ? db.reason : '', kv.status === 'rejected' ? kv.reason : '');
  return { ok, db: db.status === 'fulfilled', redis: kv.status === 'fulfilled', ts: new Date().toISOString() };
}

// Disimpan per instance, supaya dipanggil bertubi-tubi tidak membebani database dan Redis. Yang disimpan promise-nya,
// jadi permintaan yang datang bersamaan ikut menunggu pemeriksaan yang sama. `ts` = waktu diperiksa.
let simpan: { sampai: number; hasil: ReturnType<typeof periksa> } | null = null;

/** Publik untuk uptime monitor: hanya status, tanpa detail galat. 503 bila DB atau Redis gagal. */
export async function GET() {
  if (!simpan || Date.now() >= simpan.sampai) simpan = { sampai: Date.now() + 30_000, hasil: periksa() };
  const hasil = await simpan.hasil;
  return NextResponse.json(hasil, { status: hasil.ok ? 200 : 503 });
}
