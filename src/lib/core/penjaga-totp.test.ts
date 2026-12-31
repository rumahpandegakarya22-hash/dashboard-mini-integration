import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Tanpa ini, orang yang hanya tahu password bisa memasang authenticator-nya sendiri.
for (const rute of ['setup', 'enable']) {
  test(`totp/${rute} menolak sesi yang belum lolos 2FA`, () =>
    assert.match(readFileSync(`src/app/api/totp/${rute}/route.ts`, 'utf8'), /\(await getAuthState\(\)\)\.needsTotp\) \{\s*return/));
}
