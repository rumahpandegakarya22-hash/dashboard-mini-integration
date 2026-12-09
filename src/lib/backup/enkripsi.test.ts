import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { enkripsi, dekripsi } from './enkripsi';
import { dumpSql } from './dump';

const KEY = 'a'.repeat(64);

test('enkripsi lalu dekripsi mengembalikan teks asli', () => {
  const x = enkripsi("INSERT 'rahasia'", KEY);
  assert.ok(!x.includes('rahasia'));
  assert.equal(dekripsi(x, KEY), "INSERT 'rahasia'");
});

test('kunci salah atau data diubah ditolak', () => {
  const x = enkripsi('data', KEY);
  assert.throws(() => dekripsi(x, 'b'.repeat(64)));
  x[x.length - 1] ^= 1;
  assert.throws(() => dekripsi(x, KEY));
  assert.throws(() => enkripsi('x', 'pendek'));
});

test('dump bisa dipulihkan ke database kosong', async () => {
  const a = createClient({ url: ':memory:' });
  await a.executeMultiple("CREATE TABLE t (id INTEGER PRIMARY KEY, n TEXT); CREATE INDEX i ON t(n); INSERT INTO t VALUES (1,'o''brien'),(2,NULL);");
  const { sql, tabel, baris } = await dumpSql(a, 'uji');
  assert.deepEqual([tabel, baris], [1, 2]);
  const b = createClient({ url: ':memory:' });
  await b.executeMultiple(sql);
  const r = await b.execute('SELECT id, n FROM t ORDER BY id');
  assert.deepEqual(r.rows.map((x) => [x.id, x.n]), [[1, "o'brien"], [2, null]]);
});
