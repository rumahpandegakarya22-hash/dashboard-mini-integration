import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi } from './db-uji';
import { ambilLokasi, bacaPilihan, kondisiLokasi } from './lokasi';

const daftar = [
  { locationKey: 1, locationId: 'A', nama: 'Kost A', status: 'operasional' as const },
  { locationKey: 2, locationId: 'B', nama: 'Properti B', status: 'rencana' as const }
];

test('bacaPilihan membaca location_id', () => {
  assert.deepEqual(bacaPilihan('B', daftar), { mode: 'satu', lokasi: daftar[1] });
});
test('bacaPilihan tak dikenal atau kosong menjadi semua', () => {
  assert.deepEqual(bacaPilihan('zzz', daftar), { mode: 'semua' });
  assert.deepEqual(bacaPilihan(undefined, daftar), { mode: 'semua' });
});
test('kondisiLokasi', () => {
  assert.deepEqual(kondisiLokasi({ mode: 'semua' }), { sql: '1=1', args: [] });
  assert.deepEqual(kondisiLokasi({ mode: 'satu', lokasi: daftar[0] }), { sql: 'location_key = ?', args: [1] });
  assert.deepEqual(kondisiLokasi({ mode: 'satu', lokasi: daftar[0] }, 'f.location_key'), { sql: 'f.location_key = ?', args: [1] });
});
test('ambilLokasi membaca seed', async () => {
  const l = await ambilLokasi(await dbUjiBi());
  assert.deepEqual(l.map((x) => [x.locationId, x.status]), [['A', 'operasional'], ['B', 'rencana']]);
});
