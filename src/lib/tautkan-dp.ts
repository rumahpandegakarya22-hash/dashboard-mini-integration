import type { Client } from '@libsql/client';
import { fmtTanggal } from './format-tanggal';

const rapi = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** DP dicatat saat penghuni belum punya ID. Saat check-in, tautkan ke ID barunya (kamar + nama sama),
 *  termasuk judul bukti transfernya, supaya muncul di Riwayat Pembayaran. Mengembalikan peringatan bila ada. */
export async function tautkanDp(db: Client, noBooking: string): Promise<string | undefined> {
  const b = (await db.execute({ sql: 'SELECT id_penghuni, nama_penyewa, kamar_no FROM booking WHERE no_booking = ?', args: [noBooking] })).rows[0];
  const id = String(b?.id_penghuni ?? '');
  if (!id) return undefined;

  const dp = (
    await db.execute({
      sql: 'SELECT id, nama, tanggal_pembayaran FROM invoice_dp WHERE id_penghuni IS NULL AND CAST(no_kamar AS INTEGER) = ?',
      args: [Number(b.kamar_no)]
    })
  ).rows;
  const cocok = dp.filter((r) => rapi(r.nama) === rapi(b.nama_penyewa));
  if (!cocok.length) {
    if (!dp.length) return undefined;
    return `Ada DP kamar ${b.kamar_no} atas nama ${dp.map((r) => r.nama).join(', ')} yang belum tertaut ke penghuni ini (nama berbeda).`;
  }

  await db.batch(
    cocok.flatMap((r) => {
      const tgl = fmtTanggal(r.tanggal_pembayaran);
      return [
        { sql: 'UPDATE invoice_dp SET id_penghuni = ? WHERE id = ?', args: [id, Number(r.id)] },
        {
          sql: 'UPDATE dokumen SET judul = ? WHERE judul = ?',
          args: [`Bukti Pembayaran DP — ${id} — ${r.nama} (${tgl})`, `Bukti Pembayaran DP — ${r.nama} (${tgl})`]
        }
      ];
    }),
    'write'
  );
  return undefined;
}
