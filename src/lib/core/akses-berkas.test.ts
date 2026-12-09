import test from 'node:test';
import assert from 'node:assert/strict';
import { bolehBukaBerkas, bolehUpload, bolehMaster } from './akses-berkas';
import { MODULES } from '../modules/registry';

test('berkas Drive: Sales dan Marketing ditolak', () => {
  for (const r of ['owner', 'admin_finance', 'operasional'] as const) assert.equal(bolehBukaBerkas(r), true);
  for (const r of ['sales', 'marketing'] as const) assert.equal(bolehBukaBerkas(r), false);
});

test('upload: jenis dibatasi per peran, jenis tak dikenal ditolak', () => {
  assert.equal(bolehUpload('admin_finance', 'kontrak'), true);
  assert.equal(bolehUpload('marketing', 'kontrak'), false);
  assert.equal(bolehUpload('sales', 'penghuni'), false);
  assert.equal(bolehUpload('operasional', 'kondisi-kamar'), true);
  assert.equal(bolehUpload('sales', 'work-order'), true);
  assert.equal(bolehUpload('owner', 'apa-saja'), true);
  assert.equal(bolehUpload('admin_finance', 'apa-saja'), false);
});

test('master penghuni: hanya peran yang punya modul pemakainya', () => {
  assert.equal(bolehMaster('admin_finance', 'tenants', MODULES), true);
  assert.equal(bolehMaster('owner', 'tenants', MODULES), true);
  assert.equal(bolehMaster('sales', 'tenants', MODULES), false);
  assert.equal(bolehMaster('marketing', 'tenants', MODULES), false);
  assert.equal(bolehMaster('sales', 'rooms', MODULES), true);
});
