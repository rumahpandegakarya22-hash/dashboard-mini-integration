import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LibsqlError } from '@libsql/client';
import { pesanAman } from './galat';
import { GalatKri } from '../kri/db';

test('pesan validasi buatan sendiri tetap tampil', () => {
  assert.equal(pesanAman(new Error('Nominal tidak valid.'), 'x'), 'Nominal tidak valid.');
  assert.equal(pesanAman(new GalatKri('Aturan tidak ada.'), 'x'), 'Aturan tidak ada.');
});
test('galat library disembunyikan', () => {
  assert.equal(pesanAman(new LibsqlError('no such table: rahasia', 'SQLITE_ERROR'), 'Gagal.'), 'Gagal.');
  assert.equal(pesanAman(new TypeError("Cannot read properties of undefined (reading 'x')"), 'Gagal.'), 'Gagal.');
  assert.equal(pesanAman(Object.assign(new Error('invalid_grant'), { config: {}, status: 400 }), 'Gagal.'), 'Gagal.');
  assert.equal(pesanAman('teks mentah', 'Gagal.'), 'Gagal.');
});
