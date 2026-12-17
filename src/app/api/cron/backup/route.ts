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

const TARGET = [
  { nama: 'utama', url: process.env.TURSO_DATABASE_URL, token: process.env.TURSO_AUTH_TOKEN },
  { nama: 'inventory', url: process.env.INVENTORY_DATABASE_URL, token: process.env.INVENTORY_AUTH_TOKEN },
  { nama: 'bi', url: process.env.BI_TURSO_DATABASE_URL, token: process.env.BI_TURSO_AUTH_TOKEN }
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
      /* Satu berkas per database, ditimpa tiap kali. Versi sebelumnya masih bisa diambil dari
         "Kelola versi" di Drive (disimpan Google sekitar 30 hari). */
      const nama = `${t.nama}.sql.gz.enc`;
      const polaLama = new RegExp(`^${t.nama}(-\\d{4}-\\d{2}-\\d{2})?\\.sql\\.gz\\.enc$`);
      const ada = await drive.files.list({
        q: `'${folder}' in parents and name contains '${t.nama}' and trashed = false`,
        fields: 'files(id,name)',
        pageSize: 200
      });
      const [pertama, ...sisa] = (ada.data.files ?? [])
        .filter((f) => polaLama.test(f.name ?? ''))
        .sort((x, y) => Number(y.name === nama) - Number(x.name === nama));
      const media = () => ({ mimeType: 'application/octet-stream', body: Readable.from(enkripsi(sql)) });
      await withRetry(() =>
        pertama
          ? drive.files.update({ fileId: pertama.id!, requestBody: { name: nama }, media: media(), fields: 'id' })
          : drive.files.create({ requestBody: { name: nama, parents: [folder] }, media: media(), fields: 'id' })
      );
      // Berkas bertanggal dari skema lama dibuang setelah yang baru aman tersimpan.
      for (const f of sisa) await drive.files.delete({ fileId: f.id! });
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
