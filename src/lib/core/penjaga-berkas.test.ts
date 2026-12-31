import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// File Drive tidak punya "jenis", jadi hak bukanya tidak bisa diperiksa. Dengan R2 aktif jalur itu ditutup.
test('jalur Drive ditutup bila R2 aktif, sebelum Drive dipanggil', () => {
  const s = readFileSync('src/app/api/ops/berkas/[fileId]/route.ts', 'utf8');
  const tutup = s.indexOf('if (berkasAktif())');
  assert.ok(tutup > 0 && tutup < s.indexOf('driveClient().files'));
});
