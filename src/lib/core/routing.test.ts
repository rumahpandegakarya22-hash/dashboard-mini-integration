import test from 'node:test';
import assert from 'node:assert/strict';
import type { AuthState } from './auth';
import { resolveLanding, guardDashboard, guardOps } from './routing';

const dasar: AuthState = {
  signedIn: true, status: 'active', needsTotp: false, totpEnrolled: false, perluSetup2fa: false,
  user: { id: 'u', username: 'u', name: 'U', role: 'owner' }, opsRole: 'owner', opsStatus: 'active',
  dashboardUser: { id: 'u', username: 'u', name: 'U', role: 'owner', kepala: true }, dashboardRole: 'owner', dashboardStatus: 'active'
};

test('peran wajib 2FA tanpa authenticator diarahkan ke setup di semua gerbang', () => {
  const s = { ...dasar, perluSetup2fa: true };
  assert.equal(resolveLanding(s), '/2fa/setup');
  assert.equal(guardDashboard(s), '/2fa/setup');
  assert.equal(guardOps(s), '/2fa/setup');
});

test('step-up 2FA didahulukan dari setup', () => {
  assert.equal(resolveLanding({ ...dasar, needsTotp: true, perluSetup2fa: true }), '/2fa');
});

test('akun lengkap masuk dashboard', () => {
  assert.equal(resolveLanding(dasar), '/dashboard');
});
