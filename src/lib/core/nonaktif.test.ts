import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { User } from '@clerk/nextjs/server';
import { NONAKTIF_SEMUA, susunAuthState } from './auth';

test('nonaktif mematikan akses Dashboard dan Ops sekaligus', async () => {
  const publicMetadata = { role: 'admin', status: 'active', miniappRole: 'admin', miniappStatus: 'active', ...(NONAKTIF_SEMUA as Record<string, string>) };
  const s = await susunAuthState({ id: 'u', emailAddresses: [], publicMetadata, privateMetadata: {} } as unknown as User, 's', undefined);
  assert.equal(s.user, null);
  assert.equal(s.dashboardUser, null);
});
test('kedua tombol nonaktif memakai patch yang sama', () =>
  assert.equal(readFileSync('src/lib/core/auth.ts', 'utf8').match(/publicMetadata: NONAKTIF_SEMUA/g)?.length, 2));
