import { test } from 'node:test';
import assert from 'node:assert/strict';
import { klienBerkasUji } from './db-uji';
import { biDb, migrasiBi } from './db';

test('migrasiBi menerapkan semua berkas dan aman diulang', async () => {
  const db = klienBerkasUji('bi');
  const pertama = await migrasiBi(db);
  assert.ok(pertama.length >= 6);
  assert.deepEqual(await migrasiBi(db), []);
});

test('seed lokasi: A operasional, B rencana', async () => {
  const db = klienBerkasUji('bi');
  await migrasiBi(db);
  const r = await db.execute('SELECT location_key, location_id, status FROM dim_location ORDER BY location_key');
  assert.deepEqual(r.rows.map((x) => [Number(x.location_key), x.location_id, x.status]), [[1, 'A', 'operasional'], [2, 'B', 'rencana']]);
  const s = await db.execute('SELECT location_key FROM etl_source WHERE id = 1');
  assert.equal(Number(s.rows[0].location_key), 1);
});

test('tabel fakta menolak label di luar daftar', async () => {
  const db = klienBerkasUji('bi');
  await migrasiBi(db);
  await assert.rejects(
    db.execute("INSERT INTO fact_expenses (location_key, label, sumber, date_key, amount) VALUES (1, 'tebakan', 'etl', 20260101, 1)")
  );
  await db.execute("INSERT INTO fact_expenses (location_key, label, sumber, date_key, amount) VALUES (1, 'actual', 'etl', 20260101, 1)");
});

test('tidak ada kolom data pribadi', async () => {
  const db = klienBerkasUji('bi');
  await migrasiBi(db);
  const tabel = (await db.execute("SELECT name FROM sqlite_master WHERE type='table'")).rows.map((r) => String(r.name));
  const boleh = new Set(['dim_location.nama', 'etl_source.nama', 'skenario.nama', 'kpi_definition.nama', 'schema_migrations.nama', 'dq_check.nama']);
  for (const t of tabel) {
    const kol = (await db.execute(`PRAGMA table_info(${t})`)).rows.map((r) => String(r.name));
    for (const k of kol) {
      if (/^(nama|nama_penyewa|no_hp|nopol|email)$/.test(k)) assert.ok(boleh.has(`${t}.${k}`), `kolom pribadi ${t}.${k}`);
    }
  }
});

test('biDb melempar galat bila BI_TURSO_DATABASE_URL kosong', () => {
  delete process.env.BI_TURSO_DATABASE_URL;
  assert.throws(() => biDb(), /BI_TURSO_DATABASE_URL/);
});
