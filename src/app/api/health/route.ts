import { NextResponse } from 'next/server';
import { turso } from '@/lib/core/turso';
import { redis } from '@/lib/core/redis';

export const dynamic = 'force-dynamic';

/** Publik untuk uptime monitor: hanya status, tanpa detail galat. 503 bila DB atau Redis gagal. */
export async function GET() {
  const [db, kv] = await Promise.allSettled([turso().execute('SELECT 1'), redis.ping()]);
  const ok = db.status === 'fulfilled' && kv.status === 'fulfilled';
  if (!ok) console.error('[health]', db.status === 'rejected' ? db.reason : '', kv.status === 'rejected' ? kv.reason : '');
  return NextResponse.json({ ok, db: db.status === 'fulfilled', redis: kv.status === 'fulfilled', ts: new Date().toISOString() }, { status: ok ? 200 : 503 });
}
