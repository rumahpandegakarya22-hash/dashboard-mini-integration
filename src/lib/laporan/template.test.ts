import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlLabaRugi } from './template';

test('nama pembuat laporan tidak bisa menyisipkan tag', () => {
  const html = htmlLabaRugi({ baris: [] } as never, '2026-12', '<script>jahat()</script>');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
});
