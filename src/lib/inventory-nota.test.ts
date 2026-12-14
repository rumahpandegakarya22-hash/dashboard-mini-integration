import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { daftarNota, simpanNota, type BarisNota } from './inventory-nota';
import { skemaInventoryUji } from './inventory-uji';

export async function invUji(): Promise<Client> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-'));
  const c = createClient({ url: `file:${path.join(dir, 'inv.db').split(path.sep).join('/')}` });
  await skemaInventoryUji(c);
  await c.execute("INSERT INTO materials (id, name, unit) VALUES (1, 'Sabun', 'botol'), (2, 'Sapu', 'pcs')");
  return c;
}
export const nota = (ubah: { id?: string; totalNota?: number; tanggal?: string; baris?: BarisNota[] } = {}) => ({
  id: 'n1', tanggal: '2026-12-05', totalNota: 650_000, lampiranId: 'nota-000000001', oleh: 'u',
  baris: [
    { materialId: 1, jumlah: 5, total: 100_000 },
    { materialId: 2, jumlah: 2, total: 50_000 },
    { alat: { nama: 'Vakum', umurBulan: 12 }, jumlah: 1 as const, total: 500_000 }
  ] as BarisNota[],
  ...ubah
});
const hitung = async (c: Client, tabel: string) => Number((await c.execute(`SELECT COUNT(*) AS n FROM ${tabel}`)).rows[0].n);

test('nota: stok, batch, dan alat berharga; kirim ulang tidak menggandakan', async () => {
  const c = await invUji();
  assert.deepEqual(await simpanNota(c, nota()), { sudahAda: false });
  assert.deepEqual(await simpanNota(c, nota()), { sudahAda: true });
  assert.equal(await hitung(c, 'purchase_batches'), 2);
  assert.equal(Number((await c.execute('SELECT current_stock FROM materials WHERE id = 1')).rows[0].current_stock), 5);
  const alat = (await c.execute('SELECT nama, harga_beli, tanggal_beli, umur_bulan FROM alat_inventaris')).rows;
  assert.deepEqual(alat.map((a) => [a.nama, a.harga_beli, a.tanggal_beli, a.umur_bulan]), [['Vakum', 500_000, '2026-12-05', 12]]);
  const [n] = await daftarNota(c);
  assert.deepEqual([n.total, n.baris.map((b) => b.nama)], [650_000, ['Sabun', 'Sapu', 'Vakum']]);
});

test('nota salah ditolak tanpa tulisan', async () => {
  const c = await invUji();
  await assert.rejects(simpanNota(c, nota({ totalNota: 600_000 })), /tidak sama/i);
  await assert.rejects(simpanNota(c, nota({ totalNota: 500_000, baris: [{ alat: { nama: 'Vakum', umurBulan: 0 }, jumlah: 1, total: 500_000 }] })), /umur/i);
  await assert.rejects(simpanNota(c, nota({ totalNota: 100, baris: [{ materialId: 99, jumlah: 1, total: 100 }] })), /tidak ditemukan/i);
  assert.equal(await hitung(c, 'purchase_batches'), 0);
  assert.equal(await hitung(c, 'inventory_transactions'), 0);
});

test('id nota sama dengan isi lain ditolak, bukan dilaporkan tersimpan', async () => {
  const inv = await invUji();
  await simpanNota(inv, nota());
  assert.deepEqual(await simpanNota(inv, nota()), { sudahAda: true });
  await assert.rejects(simpanNota(inv, nota({ totalNota: 7, baris: [{ materialId: 1, jumlah: 1, total: 7 }] })), /isi lain/i);
});
