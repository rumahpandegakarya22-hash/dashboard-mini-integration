import type { Client } from '@libsql/client';

/** Menyalin kalkulator_skenario (DB operasional) ke skenario (DB BI). Tidak menyentuh tabel lama; aman diulang. */
export async function salinKalkulator(ops: Client, bi: Client): Promise<{ disalin: number; dilewati: number }> {
  const lama = (await ops.execute('SELECT id, nama, data, versi, dibuat_oleh, diubah_oleh, dibuat_pada, diubah_pada, dihapus_pada FROM kalkulator_skenario ORDER BY id')).rows;
  const ada = new Set((await bi.execute("SELECT sumber_ref FROM skenario WHERE sumber_ref LIKE 'kalkulator_skenario:%'")).rows.map((r) => String(r.sumber_ref)));
  const baru = lama.filter((r) => !ada.has(`kalkulator_skenario:${r.id}`));
  if (baru.length) {
    await bi.batch(baru.map((r) => ({
      sql: `INSERT INTO skenario (template, location_key, nama, input, versi, dibuat_oleh, diubah_oleh, dibuat_pada, diubah_pada, dihapus_pada, sumber_ref)
            VALUES ('kalkulator_kost', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [r.nama, r.data, r.versi, r.dibuat_oleh, r.diubah_oleh, r.dibuat_pada, r.diubah_pada, r.dihapus_pada, `kalkulator_skenario:${r.id}`] as never[]
    })), 'write');
  }
  return { disalin: baru.length, dilewati: lama.length - baru.length };
}
