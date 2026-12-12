import test from 'node:test';
import assert from 'node:assert/strict';
import { itemTanpaFoto } from './foto-kondisi';

const semua = Array.from({ length: 26 }, (_, i) => ({ item_no: i + 1, url: 'https://drive.google.com/x' }));

test('setiap item wajib foto kecuali N/A', () => {
  assert.equal(itemTanpaFoto({}, undefined).length, 26);
  assert.deepEqual(itemTanpaFoto({}, semua), []);
  assert.deepEqual(itemTanpaFoto({}, semua.filter((f) => f.item_no !== 3)), [3]);
  assert.deepEqual(itemTanpaFoto({ item03: 'N/A' }, semua.filter((f) => f.item_no !== 3)), []);
});
