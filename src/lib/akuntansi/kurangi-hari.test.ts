import test from 'node:test';
import assert from 'node:assert/strict';
import { kurangiHari } from './tagihan';

test('kurangiHari tetap jalan bila tanggal di database berakhiran enter atau spasi', () => {
  assert.equal(kurangiHari('2026-09-29\n'), '2026-09-28');
  assert.equal(kurangiHari(' 2026-03-01\r\n'), '2026-02-28');
});
