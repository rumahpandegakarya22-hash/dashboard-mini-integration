import type { Client } from '@libsql/client';

/** Trigger check-in tidak mengenal kolom lahir, jadi disalin dari booking setelahnya. */
export async function salinDataLahir(db: Client, noBooking: string): Promise<void> {
  const dari = (kol: string) => `(SELECT ${kol} FROM booking WHERE no_booking = ?)`;
  const id = dari('id_penghuni');
  await db.batch(
    [
      {
        sql: `UPDATE occupancy_history SET tempat_lahir = COALESCE(tempat_lahir, ${dari('tempat_lahir')}),
                     tanggal_lahir = COALESCE(tanggal_lahir, ${dari('tanggal_lahir')})
              WHERE id_penghuni = ${id}`,
        args: [noBooking, noBooking, noBooking]
      },
      {
        sql: `UPDATE active_tenant SET tanggal_lahir = ${dari('tanggal_lahir')}
              WHERE id_penghuni = ${id} AND (tanggal_lahir IS NULL OR TRIM(tanggal_lahir) = '')`,
        args: [noBooking, noBooking]
      }
    ],
    'write'
  );
}
