import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, DASHBOARD_ROLES, ROLE_LABEL, normalizeRole, canAccess, ROLE_DIVISI, MODULE_ACCESS } from './roles';

test('normalizeRole: kunci baru lolos, kunci lama diterjemahkan, sisanya null', () => {
  for (const r of ROLES) assert.equal(normalizeRole(r), r);
  const peta: Record<string, string> = {
    admin_finance: 'admin', staff_admin: 'admin', staff_finance: 'finance',
    staff_maintenance: 'operasional', staff_inspeksi: 'operasional', staff_cleaning: 'operasional',
    staff_sales: 'sales', staff_marketing: 'marketing'
  };
  for (const [lama, baru] of Object.entries(peta)) assert.equal(normalizeRole(lama), baru, lama);
  for (const v of ['', 'OWNER', 'tenant', null, undefined, 5]) assert.equal(normalizeRole(v), null);
});

test('label: Admin, Finance, dan Operasional', () => {
  assert.equal(ROLE_LABEL.admin, 'Admin');
  assert.equal(ROLE_LABEL.finance, 'Finance');
  assert.equal(ROLE_LABEL.operasional, 'Operasional');
});

test('DASHBOARD_ROLES = semua role; OPS_ROLES = semua kecuali pengawas', async () => {
  const { OPS_ROLES, isOpsRole, isFullView } = await import('./roles');
  assert.deepEqual([...DASHBOARD_ROLES].sort(), [...ROLES].sort());
  assert.deepEqual([...OPS_ROLES].sort(), ROLES.filter((r) => r !== 'pengawas').sort());
  assert.equal(isOpsRole('pengawas'), false);
  assert.equal(isFullView('pengawas'), true);
  assert.equal(isFullView('owner'), true);
  assert.equal(isFullView('sales'), false);
});

test('akses modul: operasional mewarisi maintenance + inspeksi + cleaning; admin_finance mewarisi admin + finance', () => {
  for (const m of ['perawatan-preventif', 'inspeksi-kebersihan', 'wo-cleaning', 'pemakaian-stok-cleaning', 'tambah-vendor']) {
    assert.equal(canAccess('operasional', m), true, m);
    assert.equal(canAccess('sales', m), false, m);
  }
  for (const m of ['pembayaran-sewa', 'penghuni-baru', 'feedback', 'pelanggaran-peraturan']) assert.equal(canAccess('admin', m), true, m);
  for (const m of ['pengeluaran', 'pendapatan-non-sewa', 'aktivitas-finansial']) {
    assert.equal(canAccess('finance', m), true, m);
    assert.equal(canAccess('admin', m), false, m);
  }
  assert.equal(canAccess('finance', 'pembayaran-sewa'), false);
  assert.equal(canAccess('finance', 'checkout'), true);
  assert.equal(canAccess('finance', 'daily-task'), true);
  assert.equal(canAccess('owner', 'pembayaran-sewa'), true);
  assert.equal(canAccess('pengawas', 'pembayaran-sewa'), false, 'pengawas tidak punya akses Mini App');
  assert.equal(canAccess('marketing', 'pembayaran-sewa'), false);
});

test('setiap peran di MODULE_ACCESS valid', () => {
  for (const rs of Object.values(MODULE_ACCESS)) for (const r of rs) assert.ok((ROLES as readonly string[]).includes(r), r);
});

test('ROLE_DIVISI: nilai DB tidak digabung', () => {
  assert.deepEqual(ROLE_DIVISI.operasional, ['Maintenance', 'Inspeksi', 'Cleaning']);
  assert.deepEqual(ROLE_DIVISI.admin, ['Admin']);
  assert.deepEqual(ROLE_DIVISI.finance, ['Finance']);
});

test('canUseInventory: Pengawas, Sales, dan Marketing ditolak', async () => {
  const { canUseInventory } = await import('./roles');
  for (const r of ['owner', 'admin', 'operasional'] as const) assert.equal(canUseInventory(r), true, r);
  for (const r of ['pengawas', 'finance', 'sales', 'marketing'] as const) assert.equal(canUseInventory(r), false, r);
  assert.equal(canUseInventory(null), false);
});

test('canUsePreForm: hanya owner dan operasional', async () => {
  const { canUsePreForm } = await import('./roles');
  for (const r of ['owner', 'operasional'] as const) assert.equal(canUsePreForm(r), true, r);
  for (const r of ['pengawas', 'admin', 'finance', 'sales', 'marketing'] as const) assert.equal(canUsePreForm(r), false, r);
});

test('Pengajuan ke Owner: untuk Operasional, Sales, Marketing; bukan untuk Owner sendiri', () => {
  for (const r of ['operasional', 'sales', 'marketing'] as const) assert.equal(canAccess(r, 'pengajuan-owner'), true, r);
  for (const r of ['owner', 'admin', 'finance'] as const) assert.equal(canAccess(r, 'pengajuan-owner'), false, r);
});
