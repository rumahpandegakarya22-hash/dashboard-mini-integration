import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRupiah, parseRupiahOptional } from './validate';

test('minus dan koma desimal ditolak, bukan diam-diam diubah', () => {
  for (const x of ['-5000', ' -Rp5.000', 'Rp -5.000', 'Rp. -5.000', '5.000,50', '1500,5', '5.000,00']) {
    assert.throws(() => parseRupiah(x), /Nominal tidak valid/, x);
    assert.throws(() => parseRupiahOptional(x), /Nominal tidak valid/, x);
  }
});
test('penulisan rupiah biasa tetap diterima', () => {
  for (const x of ['5000', '5.000', 'Rp5.000', 'Rp 5.000,-', 'Rp. 5.000', '5,000']) {
    assert.equal(parseRupiah(x), 5000, x);
    assert.equal(parseRupiahOptional(x), 5000, x);
  }
});
