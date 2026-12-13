import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { arsipkanInvoice } from './arsip';
import { ambilBerkas, idArsipInvoice } from '../core/berkas';
import { jenisDariId } from '../url-berkas';
import { bolehBukaJenis } from '../core/akses-berkas';

test('arsip invoice ke penyimpanan R2: ditemukan lagi dari nomornya, salinan VOID terpisah', async () => {
  process.env.BERKAS_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'berkas-'));
  try {
    assert.equal(await arsipkanInvoice('Sewa', 'INV-1', false, 'a.pdf', Buffer.from('v1')), undefined);
    await arsipkanInvoice('Sewa', 'INV-1', false, 'a.pdf', Buffer.from('v2'));
    await arsipkanInvoice('Sewa', 'INV-1', true, 'a-VOID.pdf', Buffer.from('void'));
    const id = idArsipInvoice('Sewa', 'INV-1');
    assert.equal(jenisDariId(id), 'invoice');
    assert.equal((await ambilBerkas(id))?.isi.toString(), 'v2');
    assert.equal((await ambilBerkas(idArsipInvoice('Sewa', 'INV-1', true)))?.isi.toString(), 'void');
    assert.equal(await ambilBerkas(idArsipInvoice('DP', 'INV-1')), null);
    assert.equal(bolehBukaJenis('finance', 'invoice'), true);
    assert.equal(bolehBukaJenis('operasional', 'invoice'), false);
  } finally {
    await fs.rm(process.env.BERKAS_DIR!, { recursive: true, force: true });
    delete process.env.BERKAS_DIR;
  }
});
