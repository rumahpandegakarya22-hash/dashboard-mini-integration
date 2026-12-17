import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { dbUjiBi, klienBerkasUji } from '../bi/db-uji';
import { dumpSql } from './dump';

const hitung = async (db: ReturnType<typeof klienBerkasUji>) => {
  const tabel = (await db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).rows.map((r) => String(r.name));
  return Object.fromEntries(await Promise.all(tabel.map(async (t) => [t, Number((await db.execute(`SELECT COUNT(*) n FROM "${t}"`)).rows[0].n)] as const)));
};

test('dump BI dipulihkan ke database kosong dengan jumlah baris sama di setiap tabel', async () => {
  const bi = await dbUjiBi();
  for (const n of ['a', 'b']) {
    await bi.execute({ sql: "INSERT INTO skenario (template, nama, input, dibuat_oleh, diubah_oleh) VALUES ('kelayakan', ?, '{}', 'o', 'o')", args: [n] });
  }
  const ids = (await bi.execute('SELECT id FROM skenario ORDER BY id')).rows.map((r) => Number(r.id));
  for (const id of ids) await bi.execute({ sql: "INSERT INTO skenario_hasil (skenario_id, versi, hasil) VALUES (?, 1, '{}')", args: [id] });
  await bi.execute("INSERT INTO peristiwa_harga (location_key, tanggal, jenis, catatan) VALUES (1, '2026-10-01', 'renovasi', 'Cat ulang')");
  await bi.execute("INSERT INTO kpi_definition (kode, nama, rumus, berlaku_dari) VALUES ('X', 'Uji', 'a/b', '2026-01-01')");

  const dump = await dumpSql(bi, 'bi');
  const kosong = klienBerkasUji('pulih');
  await kosong.executeMultiple(dump.sql);

  const asal = await hitung(bi), pulih = await hitung(kosong);
  assert.deepEqual(pulih, asal);
  assert.equal(pulih.skenario, 2);
  assert.equal(pulih.skenario_hasil, 2);
  assert.equal(dump.baris, Object.values(asal).reduce((a, b) => a + b, 0));
});

test('pola berkas lama nama bi tidak salah mengenali target lain', () => {
  const pola = new RegExp('^bi(-\\d{4}-\\d{2}-\\d{2})?\\.sql\\.gz\\.enc$');
  assert.ok(pola.test('bi.sql.gz.enc') && pola.test('bi-2026-12-17.sql.gz.enc'));
  assert.ok(!pola.test('utama.sql.gz.enc') && !pola.test('inventory.sql.gz.enc') && !pola.test('bibit.sql.gz.enc'));
});
