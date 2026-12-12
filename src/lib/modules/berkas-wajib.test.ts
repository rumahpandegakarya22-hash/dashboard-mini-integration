import test from 'node:test';
import assert from 'node:assert/strict';
import { MODULES } from './registry';
import { berkasKurang } from './show-if';

const berkas = MODULES.flatMap((m) => (m.fields ?? []).filter((f) => f.type === 'file').map((f) => ({ modul: m.id, f })));

test('semua field upload wajib; dokumen JPG/PDF, selain itu gambar', () => {
  assert.ok(berkas.length > 0);
  for (const { modul, f } of berkas) {
    assert.equal(f.required, true, `${modul}.${f.name}`);
    const dokumen = f.accept?.includes('pdf');
    assert.ok(dokumen ? f.accept === 'application/pdf,image/jpeg' : /^(image\/(png|jpeg),?)+$/.test(f.accept ?? ''), `${modul}.${f.name}: ${f.accept}`);
  }
});

test('server menolak upload wajib yang kosong, kecuali fieldnya tersembunyi', () => {
  const m = MODULES.find((x) => x.fields?.some((f) => f.type === 'file' && f.showIf))!;
  const f = m.fields!.find((x) => x.type === 'file' && x.showIf)!;
  const target = f.showIf!.equals;
  const tampil = { [f.showIf!.field]: Array.isArray(target) ? target[0] : target };
  assert.equal(berkasKurang([f], tampil)?.name, f.name);
  assert.equal(berkasKurang([f], { ...tampil, [f.name]: 'https://drive.google.com/x' }), undefined);
  assert.equal(berkasKurang([f], {}), undefined);
});
