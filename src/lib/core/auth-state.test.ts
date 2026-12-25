import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT } from 'jose';
import type { User } from '@clerk/nextjs/server';
import { susunAuthState } from './auth';
import { guardBi } from '../bi/akses';

process.env.TOTP_STEPUP_SECRET = 'rahasia-uji-rahasia-uji-rahasia-uji';

const akun = (publicMetadata: Record<string, unknown>, totp = false) =>
  ({ id: 'user_1', username: 'uji', firstName: null, lastName: null, emailAddresses: [], publicMetadata, privateMetadata: { totpEnabled: totp } }) as unknown as User;
const token = (sid: string) =>
  new SignJWT({ sid, purpose: '2fa' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h')
    .sign(new TextEncoder().encode(process.env.TOTP_STEPUP_SECRET));

test('BI: akun menunggu persetujuan ditolak', async () => {
  assert.equal(guardBi(await susunAuthState(akun({}), 's1', undefined)), '/pending');
});
test('BI: role bukan Owner ditolak', async () => {
  assert.equal(guardBi(await susunAuthState(akun({ role: 'admin', status: 'active' }), 's1', undefined)), '/dashboard');
});
test('BI: Owner ber-2FA harus membawa bukti dari sesi yang sama', async () => {
  const owner = akun({ role: 'owner', status: 'active' }, true);
  assert.equal(guardBi(await susunAuthState(owner, 's1', undefined)), '/2fa');
  assert.equal(guardBi(await susunAuthState(owner, 's1', await token('s-lain'))), '/2fa');
  assert.equal(guardBi(await susunAuthState(owner, 's1', await token('s1'))), true);
});
