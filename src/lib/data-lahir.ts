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

/** Koreksi dari form perjanjian: menimpa booking beserta salinannya (penghuni yang sudah check-in). */
export async function simpanDataLahir(db: Client, noBooking: string, lahir: { tempat: string; tanggal: string }): Promise<void> {
  const id = '(SELECT id_penghuni FROM booking WHERE no_booking = ?)';
  await db.batch(
    [
      { sql: 'UPDATE booking SET tempat_lahir = ?, tanggal_lahir = ? WHERE no_booking = ?', args: [lahir.tempat, lahir.tanggal, noBooking] },
      { sql: `UPDATE occupancy_history SET tempat_lahir = ?, tanggal_lahir = ? WHERE id_penghuni = ${id}`, args: [lahir.tempat, lahir.tanggal, noBooking] },
      { sql: `UPDATE active_tenant SET tanggal_lahir = ? WHERE id_penghuni = ${id}`, args: [lahir.tanggal, noBooking] }
    ],
    'write'
  );
}
