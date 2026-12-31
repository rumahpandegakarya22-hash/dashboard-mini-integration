import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Route ini menyalakan Chromium (dan sebagian mengirim email), jadi harus dibatasi per akun.
for (const rute of ['laporan-keuangan', 'laporan-keuangan/pdf', 'laporan-bulanan', 'laporan-bulanan/pdf', 'perjanjian']) {
  test(`${rute} memakai rate limit`, () => assert.match(readFileSync(`src/app/api/ops/admin/${rute}/route.ts`, 'utf8'), /await bolehBuatPdf\(/));
}
