/* Database uji di berkas sementara. ':memory:' tidak bisa: db.transaction() membuka koneksi lain yang kosong. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { migrasi } from '../db/migrasi';

export async function dbUji(): Promise<Client> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'akt-'));
  const db = createClient({ url: `file:${path.join(dir, 'uji.db').split(path.sep).join('/')}` });
  await migrasi(db);
  return db;
}
