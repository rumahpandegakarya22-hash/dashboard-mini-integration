import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { KartuTagihan } from '../../components/PengingatTagihan';
import { ringkasTagihan } from './ringkas';

const kartu = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }) as KartuTagihan);

test('ringkasTagihan: jumlah, nada, label, dan urutan per tahap', () => {
  const r = ringkasTagihan({ terlambat: kartu(3), jatuh_tempo: kartu(2), pengingat: kartu(1) });
  assert.deepEqual(r, [
    { label: 'Terlambat', jumlah: 3, nada: 'merah' },
    { label: 'Jatuh Tempo', jumlah: 2, nada: 'kuning' },
    { label: 'Pengingat', jumlah: 1, nada: 'biru' },
  ]);
});

test('ringkasTagihan: semua kosong menghasilkan jumlah 0', () => {
  const r = ringkasTagihan({ terlambat: [], jatuh_tempo: [], pengingat: [] });
  assert.deepEqual(r.map((b) => b.jumlah), [0, 0, 0]);
});
