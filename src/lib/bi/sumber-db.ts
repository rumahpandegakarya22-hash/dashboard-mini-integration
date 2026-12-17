import { createClient, type Client } from '@libsql/client';
import { turso } from '../core/turso';

/** Nama variabel env sumber dibaca dari tabel etl_source; hanya awalan ini yang boleh, supaya rahasia lain tak ikut terbaca. */
export const envAman = (nama: string): boolean => /^(TURSO|BI_SRC)_[A-Z0-9_]+$/.test(nama);

export function bukaSumber(s: { env_url: string; env_token: string }): Client {
  if (s.env_url === 'TURSO_DATABASE_URL') return turso();
  for (const n of [s.env_url, s.env_token]) if (!envAman(n)) throw new Error(`Nama variabel ${n} tidak diizinkan untuk sumber ETL.`);
  const url = process.env[s.env_url];
  if (!url) throw new Error(`Variabel ${s.env_url} belum di-set di environment.`);
  return createClient({ url, authToken: process.env[s.env_token] });
}
