import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStatusBooking, cekUbahStatus } from './status-booking';

test('ejaan dropdown warisan diseragamkan agar trigger database (case-sensitive) jalan', () => {
  assert.equal(normalizeStatusBooking('Check-In'), 'Check-in');
  assert.equal(normalizeStatusBooking(' CHECK-OUT '), 'Check-out');
  assert.equal(normalizeStatusBooking('Konfirmasi'), 'Konfirmasi');
});

test('Edit Data tidak boleh memicu check-in atau check-out (ada SOP masing-masing)', () => {
  assert.throws(() => cekUbahStatus('Konfirmasi', 'Check-in'), /Daftar Booking/);
  assert.throws(() => cekUbahStatus('Check-in', 'Check-out'), /Checkout/);
  assert.doesNotThrow(() => cekUbahStatus('Check-in', 'Check-in'));
  assert.doesNotThrow(() => cekUbahStatus('Check-out', 'Check-out'));
  assert.doesNotThrow(() => cekUbahStatus('Pending', 'Konfirmasi'));
});
