import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUjiBi, dbUjiOps } from '../db-uji';
import { muatHarga, ringkasLog, type LogRow } from './harga';
import type { KonteksEtl } from './jalankan';

async function siap() {
  const src = await dbUjiOps();
  const bi = await dbUjiBi();
  await src.execute("INSERT INTO tipe_kamar (nama, harga_bulan, harga_3bulan) VALUES ('Standar', 1700000, 4500000)");
  const tid = Number((await src.execute("SELECT id FROM tipe_kamar WHERE nama = 'Standar'")).rows[0].id);
  for (const n of [1, 2]) {
    await src.execute({ sql: "INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, tipe_id, harga_bulan, harga_3bulan) VALUES (?, ?, 'Standar', ?, 1, 1)", args: [`K${n}`, n, tid] });
  }
  const k = (hariIni = '2026-12-17'): KonteksEtl => ({ src, bi, sumberId: 1, locationKey: 1, hariIni, runId: 1 });
  return { src, bi, k };
}
const seri = async (bi: Client, tier = '1') =>
  (await bi.execute({ sql: 'SELECT valid_from, valid_to, nominal, asal, keyakinan FROM harga_kamar_riwayat WHERE tier = ? ORDER BY valid_from', args: [tier] })).rows;
const jumlah = async (bi: Client) => Number((await bi.execute('SELECT COUNT(*) n FROM harga_kamar_riwayat')).rows[0].n);
const invoice = (src: Client, noInv: string, periode: string, bulan: number, harga: number, void_: string | null = null) =>
  src.execute({
    sql: "INSERT INTO invoice_sewa (no_inv, nama, no_kamar, periode_awal, jumlah_bulan, harga_sewa, tipe_kamar, void_pada) VALUES (?, 'X', '1', ?, ?, ?, 'Standar', ?)",
    args: [noInv, periode, bulan, harga, void_]
  });

const baris = (n: number, tipe: string, at: string): LogRow => ({ no_kamar: n, tipe_kamar: tipe, tier: '1', harga_lama: 1500000, harga_baru: 1600000, diubah_pada: at });

test('ringkasLog meringkas update massal per tipe menjadi satu perubahan', () => {
  const r = ringkasLog([1, 2, 3].map((n) => baris(n, 'Standar', '2026-11-01 08:00:00')));
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].tipeKamar, r[0].tier, r[0].hargaLama, r[0].hargaBaru], ['Standar', '1', 1500000, 1600000]);
  assert.equal(ringkasLog([baris(1, 'Standar', '2026-11-01 08:00:00'), baris(4, 'Deluxe', '2026-11-01 08:00:00')]).length, 2);
});

test('log menghasilkan interval berurutan tanpa celah', async () => {
  const { src, bi, k } = await siap();
  const ins = (n: number, lama: number, baru: number, at: string) =>
    src.execute({ sql: "INSERT INTO kamar_harga_log (no_kamar, tipe_kamar, tier, harga_lama, harga_baru, diubah_pada) VALUES (?, 'Standar', '1', ?, ?, ?)", args: [n, lama, baru, at] });
  for (const n of [1, 2]) await ins(n, 1500000, 1600000, '2026-11-01 08:00:00');
  for (const n of [1, 2]) await ins(n, 1600000, 1700000, '2026-12-01 08:00:00');
  await muatHarga(k());
  const r = await seri(bi);
  assert.deepEqual(r.map((x) => [x.valid_from, x.valid_to, Number(x.nominal), x.asal, x.keyakinan]), [
    ['2026-11-01', '2026-12-01', 1600000, 'log', 'tinggi'],
    ['2026-12-01', null, 1700000, 'log', 'tinggi']
  ]);
});

test('snapshot hanya menambah baris bila tarif berbeda', async () => {
  const { src, bi, k } = await siap();
  await muatHarga(k('2026-12-17'));
  const awal = await seri(bi);
  assert.equal(awal.length, 1);
  assert.deepEqual([awal[0].asal, awal[0].keyakinan, awal[0].valid_from, Number(awal[0].nominal)], ['snapshot', 'sedang', '2026-12-17', 1700000]);
  assert.equal((await seri(bi, '3'))[0].nominal, 4500000);
  const n = await jumlah(bi);
  await muatHarga(k('2026-12-18'));
  assert.equal(await jumlah(bi), n);
  await src.execute('DROP TRIGGER trg_tipe_kamar_harga_log');
  await src.execute("UPDATE tipe_kamar SET harga_bulan = 1800000 WHERE nama = 'Standar'");
  await muatHarga(k('2026-12-20'));
  const r = await seri(bi);
  assert.deepEqual(r.map((x) => [x.valid_from, x.valid_to, Number(x.nominal)]), [['2026-12-17', '2026-12-20', 1700000], ['2026-12-20', null, 1800000]]);
});

test('rekonstruksi melewati invoice void dan memakai satuan total paket', async () => {
  const { src, bi, k } = await siap();
  await invoice(src, 'I1', '2026-02-01', 1, 1500000);
  await invoice(src, 'I2', '2026-02-05', 1, 9999999, '2026-02-06');
  await invoice(src, 'I3', '2026-03-01', 3, 1400000);
  await muatHarga(k());
  const t1 = (await seri(bi)).filter((x) => x.asal === 'rekonstruksi_invoice');
  assert.deepEqual(t1.map((x) => [x.valid_from, Number(x.nominal), x.keyakinan]), [['2026-02-01', 1500000, 'rendah']]);
  assert.deepEqual((await seri(bi, '3')).filter((x) => x.asal === 'rekonstruksi_invoice').map((x) => Number(x.nominal)), [4200000]);
});

test('rekonstruksi idempoten', async () => {
  const { src, bi, k } = await siap();
  await invoice(src, 'I1', '2026-02-01', 1, 1500000);
  await muatHarga(k());
  const n = await jumlah(bi);
  await muatHarga(k());
  assert.equal(await jumlah(bi), n);
});

test('booking dipakai hanya untuk seri yang tidak punya invoice', async () => {
  const { src, bi, k } = await siap();
  await invoice(src, 'I1', '2026-02-01', 1, 1500000);
  await src.execute("INSERT INTO booking (no_booking, kamar_no, tanggal_booking, durasi_bulan, harga_disepakati, deposit) VALUES ('B1', '1', '2026-03-10', 1, 1450000, 0)");
  await src.execute("INSERT INTO booking (no_booking, kamar_no, tanggal_booking, durasi_bulan, harga_disepakati, deposit) VALUES ('B2', '1', '2026-03-12', 3, 1300000, 0)");
  await muatHarga(k());
  const t1 = (await seri(bi)).map((x) => x.asal);
  assert.ok(!t1.includes('rekonstruksi_booking'));
  assert.deepEqual((await seri(bi, '3')).filter((x) => x.asal === 'rekonstruksi_booking').map((x) => [x.valid_from, Number(x.nominal)]), [['2026-03-12', 3900000]]);
});

test('jumlah_bulan tak dikenal dihitung gagal dan tidak dimuat', async () => {
  const { src, bi, k } = await siap();
  await invoice(src, 'I1', '2026-02-01', 4, 1500000);
  const r = await muatHarga(k());
  assert.equal(r.gagal, 1);
  assert.equal((await seri(bi, '4')).length, 0);
});

test('harga rekonstruksi bertanggal masa depan tidak membuat snapshot baru setiap hari', async () => {
  const { bi, k } = await siap();
  await bi.execute("INSERT INTO harga_kamar_riwayat (location_key, tipe_kamar, tier, nominal, valid_from, asal, keyakinan) VALUES (1, 'Standar', '1', 1500000, '2027-01-01', 'rekonstruksi_invoice', 'rendah')");
  await muatHarga(k('2026-12-17'));
  await muatHarga(k('2026-12-18'));
  await muatHarga(k('2026-12-19'));
  const r = (await bi.execute("SELECT COUNT(*) n FROM harga_kamar_riwayat WHERE tier = '1' AND asal = 'snapshot'")).rows[0];
  assert.equal(Number(r.n), 1);
});
