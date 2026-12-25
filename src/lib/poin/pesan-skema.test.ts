import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TingkatSkema } from './skema';

test('pesan "harus angka" tetap berbahasa Indonesia', () => {
  const r = TingkatSkema.safeParse({ ambang: 'x' });
  assert.equal(r.error?.issues[0]?.message, 'Ambang poin harus angka.');
});
