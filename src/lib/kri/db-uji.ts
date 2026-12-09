/* Hanya dipakai tes: database sementara (berkas, bukan ':memory:', karena transaksi libSQL
   pada ':memory:' membuka koneksi baru yang kosong) berisi maintenance_pm minimal dan migrasi 042. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient, type Client } from '@libsql/client';
import { jalankanMigrasi } from '../poin/db-uji';

export async function dbUjiKri(): Promise<Client> {
  const berkas = path.join(os.tmpdir(), `uji-kri-${randomUUID()}.db`).split(path.sep).join('/');
  const db = createClient({ url: `file:${berkas}` });
  process.once('exit', () => {
    try {
      db.close();
      for (const f of [berkas, `${berkas}-wal`, `${berkas}-shm`]) fs.rmSync(f, { force: true });
    } catch {}
  });
  await db.execute('CREATE TABLE maintenance_pm (id_tiket TEXT PRIMARY KEY, sumber_laporan TEXT, lokasi_item TEXT, status TEXT, tanggal_selesai TEXT)');
  await jalankanMigrasi(db, 'db/schema/042_kri.sql');
  await pastikanFasilitas(db, 'AC');
  await pastikanFasilitas(db, 'Kelistrikan');
  return db;
}

let n = 0;
export const tambahTiket = (db: Client, t: { fasilitas: string; jenis?: string; status?: string; selesai: string | null }) =>
  db.execute({
    sql: 'INSERT INTO maintenance_pm (id_tiket, sumber_laporan, lokasi_item, status, tanggal_selesai) VALUES (?, ?, ?, ?, ?)',
    args: [`P-${++n}`, t.fasilitas, t.jenis ?? 'Pembersihan Berkala', t.status ?? 'Selesai', t.selesai],
  });

export const pastikanFasilitas = (db: Client, nama: string) =>
  db.execute({ sql: 'INSERT OR IGNORE INTO kri_fasilitas (nama) VALUES (?)', args: [nama] });
