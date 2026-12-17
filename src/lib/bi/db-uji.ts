/* Hanya dipakai tes: database sementara berbasis berkas (bukan ':memory:', karena transaksi libSQL
   pada ':memory:' membuka koneksi baru yang kosong). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient, type Client } from '@libsql/client';
import { migrasi } from '../db/migrasi';
import { migrasiBi } from './db';

export function klienBerkasUji(awalan: string): Client {
  const berkas = path.join(os.tmpdir(), `uji-${awalan}-${randomUUID()}.db`).split(path.sep).join('/');
  const db = createClient({ url: `file:${berkas}` });
  process.once('exit', () => {
    try {
      db.close();
      for (const f of [berkas, `${berkas}-wal`, `${berkas}-shm`]) fs.rmSync(f, { force: true });
    } catch {}
  });
  return db;
}

export async function dbUjiBi(): Promise<Client> {
  const db = klienBerkasUji('bi');
  await migrasiBi(db);
  return db;
}

/** Skema operasional lengkap: baseline + semua db/migrasi. */
export async function dbUjiOps(): Promise<Client> {
  const db = klienBerkasUji('ops');
  await migrasi(db);
  return db;
}
