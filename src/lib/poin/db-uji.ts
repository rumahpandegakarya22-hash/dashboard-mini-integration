/* Hanya dipakai tes: database sementara dengan tabel dasar lalu migrasi 040 dan 041.
   Berkas, bukan ':memory:': transaksi libSQL pada ':memory:' membuka koneksi baru yang kosong. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient, type Client } from '@libsql/client';

/** Pemecah statement yang sama dengan scripts/apply-schema.ts. */
const pecah = (sql: string) =>
  sql.split(/\r?\n/).map((l) => (l.trim().startsWith('--') ? '' : l)).join('\n').split(';').map((s) => s.trim()).filter(Boolean);

export async function jalankanMigrasi(db: Client, berkas: string, saring: (s: string) => boolean = () => true): Promise<void> {
  for (const s of pecah(fs.readFileSync(berkas, 'utf8')).filter(saring)) {
    try {
      await db.execute(s);
    } catch (e) {
      if (!/duplicate column name/i.test(String((e as Error).message))) throw e;
    }
  }
}

export async function dbUji(): Promise<Client> {
  const berkas = path.join(os.tmpdir(), `uji-poin-${randomUUID()}.db`).split(path.sep).join('/');
  const db = createClient({ url: `file:${berkas}` });
  // Berkas sementara dihapus saat proses tes selesai. Gagal hapus (masih dikunci Windows) diabaikan.
  process.once('exit', () => {
    try {
      db.close();
      for (const f of [berkas, `${berkas}-wal`, `${berkas}-shm`]) fs.rmSync(f, { force: true });
    } catch {}
  });
  await db.execute('CREATE TABLE occupancy_history (id_penghuni TEXT PRIMARY KEY, nama TEXT, no_kamar TEXT, tanggal_mulai TEXT, tanggal_selesasi TEXT)');
  await db.execute("CREATE TABLE app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', updated_by TEXT, updated_at TEXT DEFAULT (CURRENT_TIMESTAMP))");
  await jalankanMigrasi(db, 'db/schema/033_pelanggaran_kecelakaan.sql', (s) => /^CREATE TABLE/i.test(s));
  await jalankanMigrasi(db, 'db/schema/040_poin_pelanggaran.sql');
  await jalankanMigrasi(db, 'db/schema/041_poin_tindak_lanjut.sql');
  await db.execute('CREATE TABLE active_tenant (id_penghuni TEXT, no_hp TEXT)');
  await jalankanMigrasi(db, 'db/schema/001_ops_sheets_to_turso.sql', (q) => /^CREATE TABLE IF NOT EXISTS audit_log/i.test(q));
  return db;
}
