import test from 'node:test';
import assert from 'node:assert/strict';
import { MODULES } from '../registry';
import { canAccess } from '../../core/roles';
import { HANDLERS } from './index';
import { isEditable } from '../edit';
import { kecelakaanInsertCfg } from './kecelakaan-kerja';

test('pelanggaran: form generik dan edit lama dilepas, supaya tidak ada catatan tanpa bukti atau diubah isinya', () => {
  assert.equal(HANDLERS['pelanggaran-peraturan'], undefined);
  assert.ok(!isEditable('pelanggaran-peraturan'));
});

test('kecelakaan: baris dibangun, lokasi/petugas/kronologi wajib', () => {
  const ok = { tanggal: '2026-06-10', lokasi: 'Dapur', petugas: 'Dewi', kronologi: 'Tersiram air panas', tindakan: 'Diobati' };
  assert.deepEqual(kecelakaanInsertCfg.buildRow(ok), { ...ok });
  assert.equal(kecelakaanInsertCfg.buildRow({ ...ok, tindakan: '' }).tindakan, null);
  for (const k of ['lokasi', 'petugas', 'kronologi'] as const) {
    assert.throws(() => kecelakaanInsertCfg.buildRow({ ...ok, [k]: ' ' }), Error, k);
  }
});

test('hak akses: pelanggaran admin+owner; kecelakaan admin+owner+operasional', () => {
  for (const [id, boleh] of [
    ['pelanggaran-peraturan', ['owner', 'admin_finance']],
    ['kecelakaan-kerja', ['owner', 'admin_finance', 'operasional']]
  ] as const) {
    for (const role of ['owner', 'admin_finance', 'operasional', 'sales', 'marketing'] as const) {
      assert.equal(canAccess(role, id), (boleh as readonly string[]).includes(role), `${id} / ${role}`);
    }
  }
});

test('registry: kedua modul siap; kecelakaan punya field wajib', () => {
  const p = MODULES.find((m) => m.id === 'pelanggaran-peraturan');
  const k = MODULES.find((m) => m.id === 'kecelakaan-kerja');
  assert.ok(p?.ready && k?.ready);
  assert.deepEqual(k!.fields!.filter((f) => f.required).map((f) => f.name), ['tanggal', 'lokasi', 'petugas', 'kronologi']);
});
