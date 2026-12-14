import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { nota, invUji } from '../inventory-nota.test';
import { daftarNota, simpanNota } from '../inventory-nota';
import { konsumsiFifo } from '../inventory';
import { dbUji } from './db-uji';
import { editNota, isiNilaiAwal, lengkapiPembelian, pembelianBelumLengkap, sinkronInventory } from './inventory';
import { saldoAkun } from './posting';

const detik = (iso: string) => Date.parse(`${iso}T10:00:00+07:00`) / 1000;

async function siap(): Promise<{ db: Client; inv: Client }> {
  const [db, inv] = [await dbUji(), await invUji()];
  await db.execute("INSERT INTO app_config (key, value) VALUES ('inventory_mulai', '2026-12-01')");
  return { db, inv };
}
async function pakai(inv: Client, materialId: number, qty: number, tanggal = '2026-12-10', type = 'USAGE') {
  const nilai = await konsumsiFifo(inv, materialId, qty);
  await inv.execute({ sql: 'UPDATE materials SET current_stock = current_stock - ? WHERE id = ?', args: [qty, materialId] });
  await inv.execute({
    sql: 'INSERT INTO inventory_transactions (material_id, type, quantity, total_cost, created_at) VALUES (?, ?, ?, ?, ?)',
    args: [materialId, type, -qty, nilai.totalCost, detik(tanggal)]
  });
}
const jumlahJurnal = async (db: Client) => Number((await db.execute('SELECT COUNT(*) AS n FROM akt_transaksi')).rows[0].n);
const anak = async (db: Client, ref: string) => {
  const r = await db.execute({ sql: 'SELECT kode FROM akt_akun WHERE sumber_ref = ?', args: [ref] });
  return r.rows.length ? saldoAkun(db, Number(r.rows[0].kode)) : null;
};
const sabun = (id: string, jumlah: number, total: number) => nota({ id, totalNota: total, baris: [{ materialId: 1, jumlah, total }] });
const bank = { lampiranId: 'bayar-000000001', oleh: 'u', tanggal: '2026-12-06', hariIni: '2026-12-31' };
const modal = (db: Client) => db.batch([
  { sql: "INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, sumber, dibuat_oleh) VALUES ('M', '2026-12-01', 'modal', 'Modal', 'sistem', 'u')", args: [] },
  { sql: "INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES ('M', 1002, 5000000, 0), ('M', 3001, 0, 5000000)", args: [] }
], 'write');

test('nota lalu pemakaian FIFO; sinkron dua kali tidak dobel', async () => {
  const { db, inv } = await siap();
  await simpanNota(inv, sabun('n1', 2, 20_000));
  await simpanNota(inv, sabun('n2', 5, 60_000));
  await pakai(inv, 1, 3);
  assert.equal((await sinkronInventory(db, inv, 'u')).diposting, 3);
  assert.equal((await sinkronInventory(db, inv, 'u')).diposting, 0);
  assert.equal(await saldoAkun(db, 5013), 32_000);
  assert.equal(await anak(db, 'bahan:1'), 48_000);
  assert.equal(await saldoAkun(db, 2009), 80_000);
});

test('kejadian sebelum inventory_mulai dilewati; tanpa batch berharga tidak dijurnal', async () => {
  const { db, inv } = await siap();
  await inv.execute('UPDATE materials SET current_stock = 10 WHERE id = 2');
  await pakai(inv, 2, 1, '2026-11-30');
  await pakai(inv, 2, 2);
  const r = await sinkronInventory(db, inv, 'u');
  assert.equal(r.diposting, 0);
  assert.equal(await jumlahJurnal(db), 0);
  assert.deepEqual(r.belumBernilai.map((b) => b.nama), ['Sapu']);
});

test('pelengkapan menutup 2009 dan hanya sekali', async () => {
  const { db, inv } = await siap();
  await modal(db);
  await simpanNota(inv, sabun('n1', 5, 100_000));
  await sinkronInventory(db, inv, 'u');
  assert.deepEqual(await pembelianBelumLengkap(db), [{ notaId: 'n1', tanggal: '2026-12-05', total: 100_000 }]);
  await lengkapiPembelian(db, { notaId: 'n1', sumber: 1002, ...bank });
  assert.equal(await saldoAkun(db, 2009), 0);
  assert.equal(await saldoAkun(db, 1002), 4_900_000);
  assert.deepEqual(await pembelianBelumLengkap(db), []);
  await assert.rejects(lengkapiPembelian(db, { notaId: 'n1', sumber: 1002, ...bank }), /sudah/i);
});

test('nilai awal: saldo akun anak = nilai sisa batch', async () => {
  const { db, inv } = await siap();
  await inv.execute('UPDATE materials SET current_stock = 10 WHERE id = 2');
  await isiNilaiAwal(db, inv, { materialId: 2, hargaSatuan: 5_000, tanggal: '2026-12-02', oleh: 'u' });
  assert.equal(await anak(db, 'bahan:2'), 50_000);
  assert.equal(await saldoAkun(db, 3004), 50_000);
  assert.equal(Number((await inv.execute('SELECT current_stock FROM materials WHERE id = 2')).rows[0].current_stock), 10);
  await pakai(inv, 2, 4);
  const r = await sinkronInventory(db, inv, 'u');
  assert.equal(await anak(db, 'bahan:2'), 30_000);
  assert.deepEqual(r.belumBernilai, []);
});

test('nilai awal alat: akumulasi masa lalu; alat tertaut aset tetap tanpa jurnal', async () => {
  const { db, inv } = await siap();
  await simpanNota(inv, nota({ id: 'x', totalNota: 100, baris: [{ materialId: 1, jumlah: 1, total: 100 }] }));
  await inv.execute("INSERT INTO alat_inventaris (id, nama) VALUES (7, 'Kulkas'), (8, 'AC')");
  await isiNilaiAwal(db, inv, { alatId: 7, hargaSatuan: 1_200_000, tanggalBeli: '2026-09-15', umurBulan: 12, tanggal: '2026-12-01', oleh: 'u' });
  assert.equal(await anak(db, 'alat:7'), 1_200_000);
  assert.equal(await saldoAkun(db, 1592), 300_000);
  assert.equal(await saldoAkun(db, 3004), 900_000);
  const sebelum = await jumlahJurnal(db);
  await isiNilaiAwal(db, inv, { alatId: 8, hargaSatuan: 0, asetTetapId: 3, tanggal: '2026-12-01', oleh: 'u' });
  assert.equal(await jumlahJurnal(db), sebelum);
  assert.equal(Number((await inv.execute('SELECT aset_tetap_id FROM alat_inventaris WHERE id = 8')).rows[0].aset_tetap_id), 3);
});

test('edit nota: di bawah yang terpakai ditolak; selisih harga terpakai ke beban', async () => {
  const { db, inv } = await siap();
  await modal(db);
  await simpanNota(inv, sabun('n1', 4, 40_000));
  await sinkronInventory(db, inv, 'u');
  await lengkapiPembelian(db, { notaId: 'n1', sumber: 1002, ...bank });
  await pakai(inv, 1, 2);
  await sinkronInventory(db, inv, 'u');
  const urut = Number((await inv.execute("SELECT rowid AS r FROM nota_baris WHERE nota_id = 'n1'")).rows[0].r);
  const edit = (jumlah: number, total: number) => editNota(db, inv, { notaId: 'n1', baris: [{ urut, jumlah, total }], oleh: 'u', tanggal: '2026-12-20' });
  await assert.rejects(edit(1, 40_000), /terpakai/i);
  await edit(4, 48_000);
  assert.equal(await saldoAkun(db, 5013), 24_000);
  assert.equal(await anak(db, 'bahan:1'), 24_000);
  assert.equal(await saldoAkun(db, 2009), 0);
  assert.equal(await saldoAkun(db, 1002), 4_952_000);
  assert.equal(Number((await inv.execute("SELECT total FROM nota_pembelian WHERE id = 'n1'")).rows[0].total), 48_000);
});

test('edit nota yang belum dijurnal ditolak', async () => {
  const { db, inv } = await siap();
  await simpanNota(inv, nota({ id: 'lama', tanggal: '2026-11-20', totalNota: 10_000, baris: [{ materialId: 1, jumlah: 1, total: 10_000 }] }));
  const [{ urut }] = (await daftarNota(inv, { id: 'lama' }))[0].baris;
  await assert.rejects(editNota(db, inv, { notaId: 'lama', baris: [{ urut, jumlah: 1, total: 12_000 }], oleh: 'u', tanggal: '2026-12-20' }), /belum dijurnal/i);
  assert.equal(await jumlahJurnal(db), 0);
});
