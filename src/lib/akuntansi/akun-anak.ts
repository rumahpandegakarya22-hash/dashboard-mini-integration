/* Akun per barang (induk 1004) dan per alat (induk 1503). */
import type { Transaction } from '@libsql/client';

export async function pastikanAkunAnak(tx: Transaction, induk: 1004 | 1503, ref: string, nama: string): Promise<number> {
  const ada = await tx.execute({ sql: 'SELECT kode FROM akt_akun WHERE sumber_ref = ?', args: [ref] });
  if (ada.rows.length) return Number(ada.rows[0].kode);
  const kode = Number((await tx.execute({ sql: 'SELECT COALESCE(MAX(kode), ? * 1000) + 1 AS k FROM akt_akun WHERE induk_kode = ?', args: [induk, induk] })).rows[0].k);
  let pakai = nama.trim() || ref;
  for (let n = 2; (await tx.execute({ sql: 'SELECT 1 FROM akt_akun WHERE nama = ?', args: [pakai] })).rows.length; n++) pakai = `${nama.trim() || ref} (${n})`;
  await tx.execute({
    // sistem = 1: dipakai jurnal otomatis, jadi tidak boleh dihapus atau dinonaktifkan.
    sql: `INSERT INTO akt_akun (kode, nama, kelompok, saldo_normal, arus_kas, induk_kode, sistem, sumber_ref)
          SELECT ?, ?, kelompok, saldo_normal, arus_kas, kode, 1, ? FROM akt_akun WHERE kode = ?`,
    args: [kode, pakai, ref, induk]
  });
  return kode;
}
