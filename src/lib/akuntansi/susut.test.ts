import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { simpanNota } from '../inventory-nota';
import { invUji, nota } from '../inventory-nota.test';
import { postingPenyusutan } from '../laporan/penyusutan';
import { dbUji } from './db-uji';
import { sinkronInventory } from './inventory';
import { batalkanTransaksi, catatTransaksi, saldoAkun } from './posting';
import { alatBelumLengkap, susutkanAlat } from './susut';

async function siap() {
  const [db, inv] = [await dbUji(), await invUji()];
  await db.execute("INSERT INTO app_config (key, value) VALUES ('inventory_mulai', '2026-12-01')");
  return { db, inv };
}
const susut = async (db: Client, awalan: string) =>
  (await db.execute({
    sql: "SELECT t.tanggal, j.debit FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id WHERE j.akun_kode = 5007 AND t.id LIKE ? AND j.debit > 0 ORDER BY t.id",
    args: [`${awalan}%`]
  })).rows.map((r) => [String(r.tanggal), Number(r.debit)]);

test('alat 1.000.000 umur 3: tiga kali lalu berhenti, tidak dobel, bulan terkunci bergeser', async () => {
  const { db, inv } = await siap();
  await simpanNota(inv, nota({ totalNota: 1_000_000, baris: [{ alat: { nama: 'Vakum', umurBulan: 3 }, jumlah: 1, total: 1_000_000 }] }));
  await sinkronInventory(db, inv, 'u');
  await db.execute("INSERT INTO akt_periode_tutup (periode, dikunci_oleh) VALUES ('2026-12', 'u')");
  assert.equal((await susutkanAlat(db, inv, '2027-06')).diposting, 3);
  assert.equal((await susutkanAlat(db, inv, '2027-06')).diposting, 0);
  assert.deepEqual(await susut(db, 'SUSUT-ALAT-'), [['2027-01-01', 333_333], ['2027-01-31', 333_333], ['2027-02-28', 333_334]]);
  assert.equal(await saldoAkun(db, 1592), 1_000_000);
});

test('alat tanpa harga masuk daftar belum lengkap', async () => {
  const { inv } = await siap();
  await simpanNota(inv, nota());
  await inv.execute("INSERT INTO alat_inventaris (id, nama) VALUES (9, 'Tangga')");
  assert.deepEqual(await alatBelumLengkap(inv), [{ id: 9, nama: 'Tangga' }]);
});

const aset = (db: Client) => db.execute("INSERT INTO aset_tetap (id, nama, kategori, harga_perolehan, tanggal_perolehan, umur_bulan) VALUES (5, 'Kulkas', 'Elektronik', 1200000, '2026-11-01', 12)");

test('buku baru: penyusutan aset tetap masuk akt, mulai sesudah posting terakhir', async () => {
  process.env.BUKU_BARU = '1';
  const { db } = await siap();
  await aset(db);
  await db.execute("INSERT INTO penyusutan_posting (aset_id, periode, nominal) VALUES (5, '2026-11', 100000)");
  await postingPenyusutan('2026-12', db);
  await postingPenyusutan('2026-12', db);
  assert.deepEqual(await susut(db, 'SUSUT-5-'), [['2026-12-31', 100_000]]);
  assert.equal(await saldoAkun(db, 1594), 100_000);
});

test('buku lama: penyusutan tetap ke jurnal_transaksi', async () => {
  delete process.env.BUKU_BARU;
  const { db } = await siap();
  await aset(db);
  await db.execute("INSERT OR IGNORE INTO coa (kode, nama_akun, tipe_akun, saldo_normal, kategori_arus_kas, grup_laporan) VALUES (6102, 'Beban', 'Beban', 'Debit', 'Non-Operasional', 'x'), (1902, 'Akum', 'Kontra Aset', 'Kredit', 'Non-Operasional', 'x')");
  await postingPenyusutan('2026-11', db);
  assert.equal(Number((await db.execute('SELECT COUNT(*) AS n FROM jurnal_transaksi')).rows[0].n), 1);
  assert.deepEqual(await susut(db, 'SUSUT-'), []);
});

test('beli aset: jurnal dan baris aset; dibatalkan = aset nonaktif dan susut dibalik', async () => {
  process.env.BUKU_BARU = '1';
  const { db } = await siap();
  await db.batch([
    "INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, sumber, dibuat_oleh) VALUES ('M', '2026-12-01', 'modal', 'Modal', 'sistem', 'u')",
    "INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES ('M', 1002, 5000000, 0), ('M', 3001, 0, 5000000)"
  ], 'write');
  const meta = { id: 'beli-1', tanggal: '2026-12-02', keterangan: 'Beli AC', lampiranId: 'nota-000000001', oleh: 'u', hariIni: '2026-12-31' };
  await catatTransaksi(db, { jenis: 'beli_aset', nama: 'AC', kategori: 'Elektronik', kas: 1002, nominal: 2_400_000, umurBulan: 24 }, meta);
  assert.equal(await saldoAkun(db, 1505), 2_400_000);
  const baris = (await db.execute('SELECT nama, harga_perolehan, aktif FROM aset_tetap')).rows[0];
  assert.deepEqual([baris.nama, baris.harga_perolehan, baris.aktif], ['AC', 2_400_000, 1]);
  await postingPenyusutan('2026-12', db);
  await batalkanTransaksi(db, 'beli-1', { alasan: 'salah', oleh: 'u', hariIni: '2026-12-31' });
  assert.equal(await saldoAkun(db, 1505), 0);
  assert.equal(await saldoAkun(db, 1594), 0);
  assert.equal(await saldoAkun(db, 5007), 0);
  assert.equal(Number((await db.execute('SELECT aktif FROM aset_tetap')).rows[0].aktif), 0);
});
