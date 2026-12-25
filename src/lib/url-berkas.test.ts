import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tautanUnggahan } from './url-berkas';

test('hanya tautan R2 atau Drive yang diterima', () => {
  assert.ok(tautanUnggahan(`/api/ops/berkas/r2_identitas_${'a'.repeat(32)}`));
  assert.ok(tautanUnggahan('https://drive.google.com/file/d/abc/view'));
  for (const jahat of ['https://login-palsu.example', 'https://drive.google.com.jahat.example/x', 'http://drive.google.com/x', 'javascript:alert(1)', '/api/ops/berkas/apa-saja'])
    assert.ok(!tautanUnggahan(jahat), jahat);
});

test('semua penyimpan tautan foto memeriksanya', () => {
  for (const f of ['src/lib/modules/handlers/work-order.ts', 'src/lib/modules/edit.ts', 'src/app/api/ops/admin/pre-checkin/route.ts',
    'src/app/api/ops/admin/pre-checkout/route.ts', 'src/app/api/ops/admin/penghuni/route.ts'])
    assert.match(readFileSync(f, 'utf8'), /!tautanUnggahan\(/, f);
});
