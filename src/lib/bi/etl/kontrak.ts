import type { Client } from '@libsql/client';

/** Kolom yang hilang per tabel (tabel hilang = semua kolomnya). `{}` berarti lolos. */
export async function periksaKontrak(src: Client, kontrak: Record<string, string[]>): Promise<Record<string, string[]>> {
  const hilang: Record<string, string[]> = {};
  for (const [tabel, kolom] of Object.entries(kontrak)) {
    const ada = new Set((await src.execute(`PRAGMA table_info(${tabel})`)).rows.map((r) => String(r.name)));
    const kurang = kolom.filter((k) => !ada.has(k));
    if (kurang.length) hilang[tabel] = kurang;
  }
  return hilang;
}
