import test from 'node:test';
import assert from 'node:assert/strict';
import { teksMetrik } from './format';

test('null menjadi "tidak terdefinisi"', () => {
  for (const j of ['rp', 'persen', 'bulan'] as const) assert.equal(teksMetrik(null, j), 'tidak terdefinisi');
});
test('rupiah negatif memuat tanda minus dan angkanya', () => {
  const t = teksMetrik(-49.04, 'rp');
  assert.ok(t.includes('-') && t.includes('49'), t);
});
test('bulan 2,5 menjadi "2,5 bulan"', () => assert.equal(teksMetrik(2.5, 'bulan'), '2,5 bulan'));
test('persen memakai satuan persen (bukan rasio)', () => assert.equal(teksMetrik(20, 'persen'), '20%'));
test('nilai tak hingga diperlakukan sebagai tidak terdefinisi', () => assert.equal(teksMetrik(NaN, 'rp'), 'tidak terdefinisi'));
