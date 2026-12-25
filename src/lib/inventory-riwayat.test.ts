import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getInventoryClient } from './dashboard/inventory';
import { listTransactions } from './inventory-admin';

test('riwayat tanpa filter tanggal dibatasi 12 bulan; yang lama tetap bisa difilter', async () => {
  process.env.INVENTORY_DATABASE_URL = ':memory:';
  const c = getInventoryClient();
  await c.execute('CREATE TABLE materials (id INTEGER PRIMARY KEY, name TEXT, unit TEXT)');
  await c.execute('CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT)');
  await c.execute('CREATE TABLE inventory_transactions (id INTEGER PRIMARY KEY, material_id INT, user_id TEXT, type TEXT, quantity REAL, batch_id INT, unit_price REAL, total_cost REAL, notes TEXT, created_at INT)');
  await c.execute("INSERT INTO materials VALUES (1, 'Sabun', 'pcs')");
  const kini = Math.floor(Date.now() / 1000);
  for (const [id, umurHari] of [[1, 10], [2, 500]]) {
    await c.execute({ sql: "INSERT INTO inventory_transactions VALUES (?, 1, 'u', 'USAGE', 1, NULL, NULL, NULL, NULL, ?)", args: [id, kini - umurHari * 86400] });
  }
  const ids = async (f: Parameters<typeof listTransactions>[0]) => (await listTransactions(f)).map((t) => t.id);
  assert.deepEqual(await ids({}), [1]);
  assert.deepEqual(await ids({ from: '2000-01-01' }), [1, 2]);
  assert.deepEqual(await ids({ to: '2099-01-01' }), [1, 2]);
});
