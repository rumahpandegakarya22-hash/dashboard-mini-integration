/* Hanya dipakai tes: tabel database Inventory (aslinya milik app Inventory lama). */
import type { Client } from '@libsql/client';

export async function skemaInventoryUji(c: Client): Promise<void> {
  await c.executeMultiple(`
    CREATE TABLE IF NOT EXISTS materials (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'pcs', current_stock REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0,
      description TEXT, kondisi TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS purchase_batches (id INTEGER PRIMARY KEY AUTOINCREMENT, material_id INTEGER, user_id TEXT, purchase_date INTEGER,
      quantity REAL, remaining_qty REAL, total_price REAL, price_per_unit REAL, notes TEXT, created_at INTEGER);
    CREATE TABLE IF NOT EXISTS inventory_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, material_id INTEGER, user_id TEXT, type TEXT,
      quantity REAL, batch_id INTEGER, unit_price REAL, total_cost REAL, notes TEXT, created_at INTEGER);
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE IF NOT EXISTS activity_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, action TEXT, target_data TEXT, created_at INTEGER);
  `);
}
