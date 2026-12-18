import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthState } from '../core/auth';
import { guardBi } from './akses';

const dasar: AuthState = {
  signedIn: true, status: 'active', needsTotp: false, totpEnrolled: false, perluSetup2fa: false,
  user: { id: 'u', username: 'u', name: 'U', role: 'owner' }, opsRole: 'owner', opsStatus: 'active',
  dashboardUser: { id: 'u', username: 'u', name: 'U', role: 'owner', kepala: true }, dashboardRole: 'owner', dashboardStatus: 'active'
};

test('owner boleh masuk BI', () => assert.equal(guardBi(dasar), true));
test('admin dialihkan ke dashboard', () =>
  assert.equal(guardBi({ ...dasar, dashboardUser: { ...dasar.dashboardUser!, role: 'admin' } }), '/dashboard'));
test('pengawas dialihkan ke dashboard', () =>
  assert.equal(guardBi({ ...dasar, dashboardUser: { ...dasar.dashboardUser!, role: 'pengawas' } }), '/dashboard'));
test('belum login ke /login', () => assert.equal(guardBi({ ...dasar, signedIn: false }), '/login'));
test('perlu 2FA ke /2fa', () => assert.equal(guardBi({ ...dasar, needsTotp: true }), '/2fa'));
test('tanpa akun dashboard ke /pending', () => assert.equal(guardBi({ ...dasar, dashboardUser: null }), '/pending'));
