import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUjiBi, dbUjiOps } from '../db-uji';
import { muatDim } from './dim';
import { cekKeuangan, hitungOkupansi, muatKeuangan, muatMaintenance, muatOkupansi, muatSewa } from './fakta';
import type { KonteksEtl } from './jalankan';

process.env.BI_SALT = 'garam-uji';

const kamarAktif = (no: string, rentable = true) => ({ noKamar: no, dari: '2026-01-01', sampai: null, rentable });
const sehari = (tgl: string, no = '1') => hitungOkupansi([{ noKamar: no, mulai: '2026-11-01', selesai: '2026-12-10' }], [kamarAktif(no)], tgl, tgl)[0];

test('hitungOkupansi: tanggal keluar dihitung kosong', () => {
  assert.equal(sehari('2026-12-09').occupied, true);
  assert.equal(sehari('2026-12-10').occupied, false);
  assert.equal(sehari('2026-10-31').occupied, false);
});

test('hitungOkupansi menandai bentrok bila dua hunian menutupi kamar-hari yang sama', () => {
  const r = hitungOkupansi(
    [{ noKamar: '1', mulai: '2026-11-01', selesai: null }, { noKamar: '1', mulai: '2026-11-10', selesai: null }],
    [kamarAktif('1')], '2026-11-09', '2026-11-10'
  );
  assert.deepEqual(r.map((x) => x.bentrok), [false, true]);
});

test('hitungOkupansi: 20 kamar x 30 hari = 600 tersedia, 510 terisi', () => {
  const kamar = Array.from({ length: 20 }, (_, i) => kamarAktif(String(i + 1)));
  const hunian = Array.from({ length: 17 }, (_, i) => ({ noKamar: String(i + 1), mulai: '2026-01-01', selesai: null }));
  const r = hitungOkupansi(hunian, kamar, '2026-11-01', '2026-11-30');
  assert.deepEqual([r.filter((x) => x.available).length, r.filter((x) => x.occupied).length], [600, 510]);
});

test('kamar renovasi (rentable=false) tidak masuk available', () => {
  const r = hitungOkupansi([], [kamarAktif('1', false)], '2026-11-01', '2026-11-03');
  assert.equal(r.length, 3);
  assert.ok(r.every((x) => !x.available));
});

async function siap() {
  const src = await dbUjiOps();
  const bi = await dbUjiBi();
  await src.execute("INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, luas_m2, fasilitas, harga_bulan) VALUES ('K1', 1, 'Standar', 12, 'AC', 1500000), ('K2', 2, 'Standar', 12, 'AC', 1500000)");
  await src.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P-001', 'Budi Contoh', '1', '2026-10-01')");
  let runBerikut = 0;
  const k = async (hariIni = '2026-12-17'): Promise<KonteksEtl> => {
    const r = await bi.execute({ sql: "INSERT INTO etl_run (sumber_id, langkah) VALUES (1, 'uji')" });
    runBerikut = Number(r.lastInsertRowid);
    return { src, bi, sumberId: 1, locationKey: 1, hariIni, runId: runBerikut };
  };
  await muatDim(await k());
  return { src, bi, k };
}

async function jurnal(src: Client, id: string, tanggal: string, baris: [number, number, number][], membalik: string | null = null) {
  await src.execute({ sql: "INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, sumber, dibuat_oleh, membalik_id, alasan) VALUES (?, ?, 'uji', 'uji', 'sistem', 'tes', ?, CASE WHEN ? IS NULL THEN NULL ELSE 'koreksi' END)", args: [id, tanggal, membalik, membalik] });
  for (const [akun, debit, kredit] of baris) {
    await src.execute({ sql: 'INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES (?, ?, ?, ?)', args: [id, akun, debit, kredit] });
  }
}

async function dataKeuangan(src: Client) {
  await jurnal(src, 'TAG-INV-1', '2026-11-01', [[1003, 3050000, 0], [4901, 100000, 0], [2004, 0, 3150000]]);
  await src.execute("INSERT INTO akt_tagihan (id, nomor, id_penghuni, jenis, periode_awal, periode_akhir, bruto, diskon, pajak, transaksi_id) VALUES (1, 'INV-1', 'P-001', 'sewa', '2026-11-01', '2027-01-31', 3150000, 100000, 0, 'TAG-INV-1')");
  await jurnal(src, 'TAG-INV-1-A1', '2026-11-01', [[2004, 1000000, 0], [4001, 0, 1000000]]);
  await jurnal(src, 'TAG-INV-1-A2', '2026-12-01', [[2004, 1000000, 0], [4001, 0, 1000000]]);
  for (const [ke, nominal, tempo] of [[1, 1000000, '2026-11-01'], [2, 1000000, '2026-12-01'], [3, 1050000, '2027-01-01']] as const) {
    await src.execute({ sql: 'INSERT INTO akt_jadwal_cicilan (tagihan_id, ke, nominal, jatuh_tempo) VALUES (1, ?, ?, ?)', args: [ke, nominal, tempo] });
  }
  await jurnal(src, 'PAY-1', '2026-11-02', [[1001, 1000000, 0], [1003, 0, 1000000]]);
  await jurnal(src, 'PAY-2', '2026-12-02', [[1001, 1000000, 0], [1003, 0, 1000000]]);
  await src.execute("INSERT INTO akt_alokasi (transaksi_id, tagihan_id, nominal) VALUES ('PAY-1', 1, 1000000), ('PAY-2', 1, 1000000)");
  await jurnal(src, 'TAG-D1', '2026-11-10', [[1003, 50000, 0], [4005, 0, 50000]]);
  await src.execute("INSERT INTO akt_tagihan (id, nomor, id_penghuni, jenis, bruto, transaksi_id) VALUES (2, 'DND-1', 'P-001', 'denda', 50000, 'TAG-D1')");
  await jurnal(src, 'TAG-V1', '2026-11-11', [[1003, 777000, 0], [4001, 0, 777000]]);
  await src.execute("INSERT INTO akt_tagihan (id, nomor, id_penghuni, jenis, periode_awal, periode_akhir, bruto, transaksi_id, void_pada) VALUES (3, 'INV-V', 'P-001', 'sewa', '2026-11-01', '2026-11-30', 777000, 'TAG-V1', '2026-11-12')");
  await jurnal(src, 'EXP-1', '2026-11-15', [[5001, 500000, 0], [1001, 0, 500000]]);
  await jurnal(src, 'CAP-1', '2026-11-20', [[1504, 2000000, 0], [1001, 0, 2000000]]);
  await jurnal(src, 'DEP-1', '2026-11-30', [[5001, 100000, 0], [1594, 0, 100000]]);
}

const n = async (bi: Client, sql: string) => Number((await bi.execute(sql)).rows[0].n);

test('muatOkupansi menulis kamar-hari dan mencatat dq_check tanpa bentrok', async () => {
  const { bi, k } = await siap();
  const ctx = await k();
  const r = await muatOkupansi(ctx);
  assert.equal(r.gagal, 0);
  assert.equal(await n(bi, "SELECT COUNT(*) n FROM fact_occupancy WHERE occupied_flag = 1"), 78);
  const dq = (await bi.execute({ sql: "SELECT lulus FROM dq_check WHERE etl_run_id = ? AND nama = 'tidak ada kamar-hari bentrok'", args: [ctx.runId] })).rows;
  assert.deepEqual(dq.map((x) => Number(x.lulus)), [1]);
});

test('muatSewa: tagihan void tidak masuk fact_rentals', async () => {
  const { src, bi, k } = await siap();
  await dataKeuangan(src);
  await muatSewa(await k());
  const r = (await bi.execute('SELECT contracted_rent, discount, net_rent, rental_start_date, rental_end_date, rental_status, tenant_key, room_key FROM fact_rentals')).rows;
  assert.equal(r.length, 1);
  assert.deepEqual([Number(r[0].contracted_rent), Number(r[0].discount), Number(r[0].net_rent), r[0].rental_start_date, r[0].rental_end_date, r[0].rental_status], [3150000, 100000, 3050000, '2026-11-01', '2027-01-31', 'berjalan']);
  assert.ok(r[0].tenant_key !== null && r[0].room_key !== null);
});

test('muatKeuangan: pembayaran, tagihan jatuh tempo, beban, CAPEX, dan pendapatan', async () => {
  const { src, bi, k } = await siap();
  await dataKeuangan(src);
  await muatKeuangan(await k());
  const bayar = (await bi.execute('SELECT payment_amount, payment_date_key, due_date_key, invoice_ref FROM fact_payments ORDER BY payment_date_key')).rows;
  assert.deepEqual(bayar.map((x) => [Number(x.payment_amount), Number(x.payment_date_key), Number(x.due_date_key), x.invoice_ref]), [
    [1000000, 20261102, 20261101, 'INV-1'], [1000000, 20261202, 20261201, 'INV-1']
  ]);
  const tagih = (await bi.execute('SELECT invoice_ref, due_date_key, amount FROM fact_billing ORDER BY due_date_key, invoice_ref')).rows;
  assert.deepEqual(tagih.map((x) => [x.invoice_ref, Number(x.due_date_key), Number(x.amount)]), [
    ['INV-1', 20261101, 1000000], ['DND-1', 20261110, 50000], ['INV-1', 20261201, 1000000], ['INV-1', 20270101, 1050000]
  ]);
  assert.equal(await n(bi, "SELECT SUM(amount) n FROM fact_expenses WHERE capex_opex_flag = 'OPEX'"), 600000);
  assert.equal(await n(bi, "SELECT SUM(amount) n FROM fact_expenses WHERE capex_opex_flag = 'CAPEX'"), 2000000);
  assert.equal(await n(bi, 'SELECT SUM(r.amount) n FROM fact_revenue r JOIN dim_account a ON a.account_key = r.account_key WHERE a.account_code = 4001'), 2777000);
});

test('pembayaran yang dibalik tidak masuk fact_payments', async () => {
  const { src, bi, k } = await siap();
  await dataKeuangan(src);
  await jurnal(src, 'REV-PAY-2', '2026-12-03', [[1003, 1000000, 0], [1001, 0, 1000000]], 'PAY-2');
  await muatKeuangan(await k());
  assert.equal(await n(bi, 'SELECT SUM(payment_amount) n FROM fact_payments'), 1000000);
});

test('baris yang tidak lagi memenuhi syarat dihapus pada muat berikutnya', async () => {
  const { src, bi, k } = await siap();
  await dataKeuangan(src);
  await muatKeuangan(await k());
  assert.equal(await n(bi, 'SELECT COUNT(*) n FROM fact_payments'), 2);
  await jurnal(src, 'REV-PAY-2', '2026-12-03', [[1003, 1000000, 0], [1001, 0, 1000000]], 'PAY-2');
  await muatKeuangan(await k());
  assert.equal(await n(bi, 'SELECT COUNT(*) n FROM fact_payments'), 1);
});

test('muat dua kali tidak menggandakan baris', async () => {
  const { src, bi, k } = await siap();
  await dataKeuangan(src);
  await src.execute("INSERT INTO maintenance_cm (id_tiket, tanggal_lapor, tanggal_selesai, kategori, lokasi_item, biaya, status, durasi_perbaikan_hari) VALUES ('CM-1', '2026-11-05', '2026-11-07', 'Listrik', 'Kamar 1', 150000, 'Selesai', 2)");
  const tabel = ['fact_occupancy', 'fact_rentals', 'fact_payments', 'fact_billing', 'fact_expenses', 'fact_revenue', 'fact_maintenance'];
  const jalan = async () => { const c = await k(); await muatOkupansi(c); await muatSewa(c); await muatKeuangan(c); await muatMaintenance(c); };
  await jalan();
  const awal = await Promise.all(tabel.map((t) => n(bi, `SELECT COUNT(*) n FROM ${t}`)));
  assert.ok(awal.every((x) => x > 0), String(awal));
  await jalan();
  assert.deepEqual(await Promise.all(tabel.map((t) => n(bi, `SELECT COUNT(*) n FROM ${t}`))), awal);
});

test('muatMaintenance memetakan tiket ke kamar, biaya, dan jam penyelesaian', async () => {
  const { src, bi, k } = await siap();
  await src.execute("INSERT INTO maintenance_cm (id_tiket, tanggal_lapor, tanggal_selesai, kategori, lokasi_item, biaya, status, durasi_perbaikan_hari) VALUES ('CM-1', '2026-11-05', '2026-11-07', 'Listrik', 'Kamar 1', 150000, 'Selesai', 2)");
  await muatMaintenance(await k());
  const r = (await bi.execute('SELECT report_date_key, completion_date_key, room_key, issue_category, repair_cost, resolution_hours FROM fact_maintenance')).rows[0];
  assert.deepEqual([Number(r.report_date_key), Number(r.completion_date_key), r.issue_category, Number(r.repair_cost), Number(r.resolution_hours)], [20261105, 20261107, 'Listrik', 150000, 48]);
  assert.ok(r.room_key !== null);
});

test('dq_check pembayaran dan beban lulus, lalu gagal bila fakta diubah manual', async () => {
  const { src, bi, k } = await siap();
  await dataKeuangan(src);
  const ctx = await k();
  await muatKeuangan(ctx);
  const dq = async (nama: string) => (await bi.execute({ sql: 'SELECT lulus FROM dq_check WHERE etl_run_id = ? AND nama = ? ORDER BY id DESC', args: [ctx.runId, nama] })).rows.map((x) => Number(x.lulus));
  assert.deepEqual(await dq('total pembayaran BI = total alokasi bersih di sumber'), [1]);
  assert.deepEqual(await dq('total beban BI = total beban bersih di sumber'), [1]);
  await bi.execute('UPDATE fact_payments SET payment_amount = payment_amount + 1 WHERE id = (SELECT MIN(id) FROM fact_payments)');
  await cekKeuangan(ctx);
  assert.deepEqual(await dq('total pembayaran BI = total alokasi bersih di sumber'), [0, 1]);
});

test('kamar yang sedang perawatan saat ETL pertama tetap tersedia pada hari-hari sebelum riwayat dicatat', async () => {
  const src = await dbUjiOps();
  const bi = await dbUjiBi();
  await src.execute("INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan) VALUES ('K1', 1, 'Standar', 1500000)");
  await src.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P-001', 'X', '1', '2026-10-01')");
  await src.execute("INSERT INTO kamar_maintenance (no_kamar, sumber, ref) VALUES ('1', 'manual', 'x')");
  const r = await bi.execute("INSERT INTO etl_run (sumber_id, langkah) VALUES (1, 'uji')");
  const ctx: KonteksEtl = { src, bi, sumberId: 1, locationKey: 1, hariIni: '2026-12-17', runId: Number(r.lastInsertRowid) };
  await muatDim(ctx);
  await muatOkupansi(ctx);
  const lalu = (await bi.execute("SELECT available_flag a, occupied_flag o FROM fact_occupancy WHERE date_key = 20261101")).rows[0];
  assert.deepEqual([Number(lalu.a), Number(lalu.o)], [1, 1]);
  const kini = (await bi.execute("SELECT available_flag a FROM fact_occupancy WHERE date_key = 20261217")).rows[0];
  assert.equal(Number(kini.a), 0);
});
