import fs from 'node:fs';
import path from 'node:path';
import type { Client } from '@libsql/client';

/**
 * Pelari migrasi. Database kosong: jalankan db/baseline.sql. Database yang sudah berisi tabel
 * (produksi lama): baseline hanya dicatat, tidak dijalankan. `awalan` mengganti awalan ID "KTD-" di trigger database baru. Lalu semua db/migrasi/*.sql yang
 * belum tercatat, urut nama. Menjalankan ulang aman.
 */
export async function migrasi(db: Client, root = process.cwd(), awalan = 'KTD'): Promise<string[]> {
  await db.execute('CREATE TABLE IF NOT EXISTS schema_migrations (nama TEXT PRIMARY KEY, diterapkan_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const sudah = new Set((await db.execute('SELECT nama FROM schema_migrations')).rows.map((r) => String(r.nama)));
  const baru: string[] = [];
  const catat = (nama: string) => db.execute({ sql: 'INSERT INTO schema_migrations (nama) VALUES (?)', args: [nama] });

  if (!sudah.has('baseline')) {
    const ada = (await db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='kamar'")).rows.length > 0;
    if (!ada) await db.executeMultiple(fs.readFileSync(path.join(root, 'db/baseline.sql'), 'utf8').replaceAll('KTD-', `${awalan}-`));
    await catat('baseline');
    baru.push(ada ? 'baseline (dicatat, tabel sudah ada)' : 'baseline');
  }

  const dir = path.join(root, 'db/migrasi');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : [];
  for (const f of files) {
    if (sudah.has(f)) continue;
    await db.executeMultiple(fs.readFileSync(path.join(dir, f), 'utf8'));
    await catat(f);
    baru.push(f);
  }
  return baru;
}
