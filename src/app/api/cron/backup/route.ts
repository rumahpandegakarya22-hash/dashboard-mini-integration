import { NextRequest, NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import { createClient } from '@libsql/client';
import { cronDiizinkan } from '@/lib/laporan-bulanan/cron';
import { dumpSql } from '@/lib/backup/dump';
import { enkripsi } from '@/lib/backup/enkripsi';
import { driveClient, withRetry } from '@/lib/core/google';
import { setConfig } from '@/lib/app-config';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const SIMPAN = 30; // jumlah backup terbaru per database yang disimpan di Drive

const TARGET = [
  { nama: 'utama', url: process.env.TURSO_DATABASE_URL, token: process.env.TURSO_AUTH_TOKEN },
  { nama: 'inventory', url: process.env.INVENTORY_DATABASE_URL, token: process.env.INVENTORY_AUTH_TOKEN }
];

export async function GET(req: NextRequest) {
  if (!cronDiizinkan(req.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Tidak diizinkan.' }, { status: 401 });
  }
  const folder = process.env.DRIVE_FOLDER_BACKUP;
  if (!folder || !process.env.BACKUP_KEY) {
    return NextResponse.json({ error: 'DRIVE_FOLDER_BACKUP dan BACKUP_KEY belum diisi.' }, { status: 500 });
  }

  const hasil: Record<string, string> = {};
  const drive = driveClient();
  for (const t of TARGET) {
    if (!t.url || !t.token) continue;
    const db = createClient({ url: t.url, authToken: t.token });
    try {
      const { sql, tabel, baris } = await dumpSql(db, t.nama);
      const tgl = new Date().toISOString().slice(0, 10);
      await withRetry(() =>
        drive.files.create({
          requestBody: { name: `${t.nama}-${tgl}.sql.gz.enc`, parents: [folder] },
          media: { mimeType: 'application/octet-stream', body: Readable.from(enkripsi(sql)) },
          fields: 'id'
        })
      );
      const lama = await drive.files.list({
        q: `'${folder}' in parents and name contains '${t.nama}-' and trashed = false`,
        orderBy: 'name desc',
        fields: 'files(id)',
        pageSize: 200
      });
      for (const f of (lama.data.files ?? []).slice(SIMPAN)) await drive.files.delete({ fileId: f.id! });
      hasil[t.nama] = `${tabel} tabel, ${baris} baris`;
    } catch (e) {
      console.error('[backup]', t.nama, e);
      hasil[t.nama] = 'GAGAL';
    } finally {
      db.close();
    }
  }
  const gagal = Object.values(hasil).includes('GAGAL') || Object.keys(hasil).length === 0;
  if (!gagal) await setConfig('backup_terakhir', new Date().toISOString(), 'cron backup').catch(() => {});
  return NextResponse.json({ ok: !gagal, hasil }, { status: gagal ? 500 : 200 });
}
