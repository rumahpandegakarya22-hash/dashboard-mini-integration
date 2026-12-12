import test from 'node:test';
import assert from 'node:assert/strict';
import { sewaTertunggak } from './tunggakan';

test('tenggang 7 hari, lewat itu prorata sejak jatuh tempo', () => {
  assert.deepEqual(sewaTertunggak('2026-03-01', '2026-02-20', 1_500_000), { hari: 0, sewa: 0 });
  assert.deepEqual(sewaTertunggak('2026-03-01', '2026-03-08', 1_500_000), { hari: 0, sewa: 0 });
  assert.deepEqual(sewaTertunggak('2026-03-01', '2026-03-09', 1_500_000), { hari: 8, sewa: 400_000 });
  assert.deepEqual(sewaTertunggak('2026-03-01', '2026-03-31', 1_500_000), { hari: 30, sewa: 1_500_000 });
});
