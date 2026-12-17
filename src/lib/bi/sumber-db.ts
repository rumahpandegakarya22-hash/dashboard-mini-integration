import { createClient, type Client } from '@libsql/client';
import { turso } from '../core/turso';

/** Nama variabel env sumber dibaca dari tabel etl_source; hanya awalan ini yang boleh, supaya rahasia lain tak ikut terbaca. */
export const envAman = (nama: string, jenis?: 'URL' | 'TOKEN'): boolean =>
  /^(TURSO|BI_SRC)_[A-Z0-9_]+$/.test(nama) && (!jenis || nama.endsWith(`_${jenis}`));

export function bukaSumber(s: { env_url: string; env_token: string }): Client {
  if (s.env_url === 'TURSO_DATABASE_URL') return turso();
  if (!envAman(s.env_url, 'URL') || !envAman(s.env_token, 'TOKEN')) throw new Error('Nama variabel sumber ETL tidak diizinkan.');
  const url = process.env[s.env_url];
  if (!url) throw new Error(`Variabel ${s.env_url} belum di-set di environment.`);
  return createClient({ url, authToken: process.env[s.env_token] });
}
