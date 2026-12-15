import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUji } from './db-uji';
import { bacaWoId, muatDariWo } from './dari-wo';

test('woId dari tautan: hanya bilangan bulat positif', () => {
  assert.equal(bacaWoId({ woId: '12' }), 12);
  for (const sp of [{}, { woId: '0' }, { woId: '-3' }, { woId: 'abc' }, { woId: ['1', '2'] }]) assert.equal(bacaWoId(sp), null);
});

test('isi form dibaca dari WO Finance yang belum selesai', async () => {
  const db = await dbUji();
  await db.execute("INSERT INTO work_orders (id, tanggal_input, petugas, divisi_asal, kategori, lokasi_item, deskripsi, prioritas, tujuan_divisi, status, nominal, ref_tiket) VALUES (1, '2026-12-10', 'u', 'Maintenance', 'k', 'A1', 'Ganti keran', 'Sedang', 'Finance', 'Pending', 150000, 'T-9'), (2, '2026-12-10', 'u', 'Maintenance', 'k', 'A2', 'x', 'Sedang', 'Maintenance', 'Pending', 1, NULL), (3, '2026-12-10', 'u', 'Maintenance', 'k', 'A3', 'y', 'Sedang', 'Finance', 'Complete', 1, NULL)");
  assert.deepEqual(await muatDariWo(db, 1), { woId: 1, tanggal: '2026-12-10', nominal: 150000, keterangan: 'Ganti keran — A1 (T-9)' });
  assert.equal(await muatDariWo(db, 2), null);
  assert.equal(await muatDariWo(db, 3), null);
  assert.equal(await muatDariWo(db, 99), null);
  assert.equal(await muatDariWo(db, null), null);
});
