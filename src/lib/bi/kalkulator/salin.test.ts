import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi, klienBerkasUji } from '../db-uji';
import { salinKalkulator } from './salin';

async function opsLama() {
  const ops = klienBerkasUji('kalk-lama');
  await ops.execute(`CREATE TABLE kalkulator_skenario (
    id INTEGER PRIMARY KEY AUTOINCREMENT, nama TEXT NOT NULL, data TEXT NOT NULL, versi INTEGER NOT NULL DEFAULT 1,
    dibuat_oleh TEXT NOT NULL, diubah_oleh TEXT NOT NULL, dibuat_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
    diubah_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP), dihapus_pada TEXT)`);
  for (const [nama, data, hapus] of [['Dasar', '{"a":1}', null], ['Optimis', '{"b":2}', null], ['Lama', '{"c":3}', '2026-11-30 10:00:00']]) {
    await ops.execute({ sql: "INSERT INTO kalkulator_skenario (nama, data, versi, dibuat_oleh, diubah_oleh, dihapus_pada) VALUES (?, ?, 2, 'owner', 'owner', ?)", args: [nama, data, hapus] });
  }
  return ops;
}

test('menyalin semua baris termasuk yang dihapus lunak', async () => {
  const [ops, bi] = [await opsLama(), await dbUjiBi()];
  assert.deepEqual(await salinKalkulator(ops, bi), { disalin: 3, dilewati: 0 });
  const r = (await bi.execute("SELECT nama, template, location_key, versi, dihapus_pada FROM skenario ORDER BY id")).rows;
  assert.deepEqual(r.map((x) => [x.nama, x.template, x.location_key, Number(x.versi)]), [['Dasar', 'kalkulator_kost', null, 2], ['Optimis', 'kalkulator_kost', null, 2], ['Lama', 'kalkulator_kost', null, 2]]);
  assert.equal(r[2].dihapus_pada, '2026-11-30 10:00:00');
});

test('idempoten: panggilan kedua tidak menyalin ulang', async () => {
  const [ops, bi] = [await opsLama(), await dbUjiBi()];
  await salinKalkulator(ops, bi);
  assert.deepEqual(await salinKalkulator(ops, bi), { disalin: 0, dilewati: 3 });
  assert.equal(Number((await bi.execute('SELECT COUNT(*) n FROM skenario')).rows[0].n), 3);
});

test('isi input sama persis dengan data lama, tabel lama tidak disentuh', async () => {
  const [ops, bi] = [await opsLama(), await dbUjiBi()];
  await salinKalkulator(ops, bi);
  assert.deepEqual((await bi.execute('SELECT input FROM skenario ORDER BY id')).rows.map((x) => x.input), ['{"a":1}', '{"b":2}', '{"c":3}']);
  assert.equal(Number((await ops.execute('SELECT COUNT(*) n FROM kalkulator_skenario')).rows[0].n), 3);
});

test('baris yang sumber_ref-nya sudah ada dilewati, sisanya disalin', async () => {
  const [ops, bi] = [await opsLama(), await dbUjiBi()];
  await bi.execute("INSERT INTO skenario (template, nama, input, dibuat_oleh, diubah_oleh, sumber_ref) VALUES ('kalkulator_kost', 'Dasar', '{}', 'owner', 'owner', 'kalkulator_skenario:1')");
  assert.deepEqual(await salinKalkulator(ops, bi), { disalin: 2, dilewati: 1 });
});
