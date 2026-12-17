import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canOpenView, ROLE_NAV } from '../../../config/dashboard-nav';
import { DASHBOARD_ROLES } from '../../core/roles';

test('kalkulator tidak ada lagi di menu Dashboard', () => {
  assert.equal(canOpenView('owner', 'kalkulator'), false);
  assert.ok(!ROLE_NAV.owner.pages.some((p) => p.id === 'kalkulator'));
  for (const r of DASHBOARD_ROLES.filter((r) => r !== 'owner')) assert.equal(canOpenView(r, 'kalkulator'), false, r);
});

test('Pengawas tetap melihat halaman Owner lainnya', () => {
  const owner = ROLE_NAV.owner.pages.map((p) => p.id).filter((id) => id !== 'analitik');
  assert.deepEqual(ROLE_NAV.pengawas.pages.map((p) => p.id), owner);
});

test('menu Analitik hanya untuk owner', () => {
  assert.equal(canOpenView('owner', 'analitik'), true);
  for (const r of DASHBOARD_ROLES.filter((r) => r !== 'owner')) {
    assert.equal(canOpenView(r, 'analitik'), false, `${r} tidak boleh membuka analitik`);
  }
});
