import type { Client } from '@libsql/client';

/** ADM/PSK/TD/NNN/YYYY. Urut per tahun; booking yang sama selalu mendapat nomor yang sama. */
export async function nomorPerjanjian(db: Client, noBooking: string, tahun: number): Promise<string> {
  const awalan = `perjanjian_no:${tahun}:`;
  const key = awalan + noBooking;
  // Satu statement supaya dua permintaan bersamaan tidak mendapat nomor yang sama.
  await db.execute({
    sql: `INSERT INTO app_config (key, value)
          SELECT ?, COALESCE(MAX(CAST(value AS INTEGER)), 0) + 1 FROM app_config WHERE substr(key, 1, ?) = ?
          ON CONFLICT(key) DO NOTHING`,
    args: [key, awalan.length, awalan]
  });
  const n = Number((await db.execute({ sql: 'SELECT value FROM app_config WHERE key = ?', args: [key] })).rows[0].value);
  if (n > 999) throw new Error(`Nomor perjanjian tahun ${tahun} sudah mencapai 999.`);
  return `ADM/PSK/TD/${String(n).padStart(3, '0')}/${tahun}`;
}
