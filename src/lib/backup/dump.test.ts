import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { dumpSql } from './dump';

test('backup bisa dipulihkan walau tabelnya punya kolom hitungan', async () => {
  const asal = createClient({ url: ':memory:' });
  await asal.executeMultiple('CREATE TABLE t (a INTEGER, b INTEGER GENERATED ALWAYS AS (a * 2) STORED); INSERT INTO t (a) VALUES (21);');
  const tujuan = createClient({ url: ':memory:' });
  await tujuan.executeMultiple((await dumpSql(asal, 'uji')).sql);
  assert.equal(Number((await tujuan.execute('SELECT b FROM t')).rows[0].b), 42);
});
