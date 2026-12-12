import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenView, navPages } from '../../config/dashboard-nav';
import { DASHBOARD_ROLES } from '../core/roles';

test('Target KPI: staf biasa tidak punya menu dan tidak bisa membuka', () => {
  for (const r of ['admin', 'finance', 'sales', 'marketing', 'operasional'] as const) {
    assert.equal(canOpenView(r, 'target'), false, r);
    assert.ok(!navPages(r).some((p) => p.id === 'target'), r);
  }
});

test('Target KPI: kepala divisi, Owner, dan Pengawas melihatnya', () => {
  for (const r of ['admin', 'finance', 'sales', 'marketing', 'operasional'] as const) assert.equal(canOpenView(r, 'target', true), true, r);
  for (const r of ['owner', 'pengawas'] as const) assert.equal(canOpenView(r, 'target'), true, r);
});

test('halaman lain tidak terpengaruh status kepala', () => {
  for (const r of DASHBOARD_ROLES) assert.equal(canOpenView(r, 'overview'), true, r);
});
