import test from 'node:test';
import assert from 'node:assert/strict';
import { bukaSumber, envAman } from './sumber-db';

test('envAman hanya menerima nama variabel sumber TURSO_ atau BI_SRC_', () => {
  assert.equal(envAman('TURSO_DATABASE_URL'), true);
  assert.equal(envAman('BI_SRC_B_URL'), true);
  for (const x of ['BACKUP_KEY', 'CLERK_SECRET_KEY', 'turso_url', 'TURSO_', 'TURSO URL', '']) assert.equal(envAman(x), false, x);
});

test('bukaSumber menolak nama env tak aman dan env yang belum di-set', () => {
  assert.throws(() => bukaSumber({ env_url: 'BACKUP_KEY', env_token: 'TURSO_AUTH_TOKEN' }), /tidak diizinkan/);
  delete process.env.BI_SRC_X_URL;
  assert.throws(() => bukaSumber({ env_url: 'BI_SRC_X_URL', env_token: 'BI_SRC_X_TOKEN' }), /belum di-set/);
});
