import test from 'node:test';
import assert from 'node:assert/strict';

process.env.BUKU_BARU = '1';

test('buku baru: Ekuitas dan CALK ikut laporan bulanan, hanya untuk Owner dan Finance', async () => {
  const { cariLaporan, boleh, laporanUntukEmail } = await import('./registry');
  for (const id of ['Ekuitas', 'CALK']) {
    const def = cariLaporan(id);
    assert.ok(def?.tersembunyi && def.email, id);
    assert.equal(boleh('finance', def), true);
    assert.equal(boleh('sales', def), false);
  }
  assert.ok(laporanUntukEmail().some((l) => l.id === 'CALK'));
});
