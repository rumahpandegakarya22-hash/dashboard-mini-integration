import test from 'node:test';
import assert from 'node:assert/strict';
import { modulLama } from './modul-lama';

test('modul keuangan lama mati hanya saat buku baru aktif', () => {
  const awal = process.env.BUKU_BARU;
  try {
    process.env.BUKU_BARU = '';
    assert.equal(modulLama('pengeluaran'), false);
    process.env.BUKU_BARU = '1';
    for (const id of ['pembayaran-sewa', 'pendapatan-non-sewa', 'aktivitas-finansial', 'pengeluaran']) assert.equal(modulLama(id), true, id);
    assert.equal(modulLama('feedback'), false);
  } finally {
    if (awal === undefined) delete process.env.BUKU_BARU; else process.env.BUKU_BARU = awal;
  }
});
