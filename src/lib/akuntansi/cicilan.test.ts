import { test } from 'node:test';
import assert from 'node:assert/strict';
import { susunJadwal } from './cicilan';

test('jadwal awal: dibagi rata, sisa pembulatan di cicilan terakhir, jatuh tempo bulanan', () => {
  assert.deepEqual(susunJadwal(1000, 3, '2027-01-31', []), [
    { nominal: 333, jatuhTempo: '2027-01-31' }, { nominal: 333, jatuhTempo: '2027-02-28' }, { nominal: 334, jatuhTempo: '2027-03-31' }
  ]);
});

test('isian tangan dipertahankan; yang lain membagi rata kekurangannya', () => {
  assert.deepEqual(susunJadwal(1000, 3, '2026-12-16', [{ nominal: 500 }, { jatuhTempo: '2027-01-05' }]).map((j) => [j.nominal, j.jatuhTempo]), [
    [500, '2026-12-16'], [250, '2027-01-05'], [250, '2027-02-16']
  ]);
});
