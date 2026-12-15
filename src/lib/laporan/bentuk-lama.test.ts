import test from 'node:test';
import assert from 'node:assert/strict';
import { siapLama, lama } from '../akuntansi/salin.test';
import { PETA_AKUN, salinRiwayat } from '../akuntansi/salin';
import { salinTagihan } from '../akuntansi/salin-tagihan';
import { catatTransaksi, dalamTransaksi } from '../akuntansi/posting';
import { terbitTagihan } from '../akuntansi/tagihan';
import { dbUji } from '../akuntansi/db-uji';
import { coaBentukLama, jurnalBentukLama, paymentBentukLama } from './bentuk-lama';

const meta = (id: string) => ({ id, tanggal: '2026-12-10', keterangan: 'uji', lampiranId: 'f', oleh: 'u', hariIni: '2026-12-15' });

test('jurnal hasil salin sama dengan tabel lama setelah dipetakan', async () => {
  const db = await siapLama();
  await lama(db, 1103, 4101, 1000, 'sewa', '2026-04-10');
  await lama(db, 5101, 1103, 400, 'listrik', '2026-05-02', 'Non-Operasional');
  await lama(db, 2104, 2105, 300, 'Pemakaian DP x', '2026-05-03');
  await salinRiwayat(db);
  const baru = (await jurnalBentukLama(db)).map((r) => `${r.tanggal}|${r.akun_debit_kode}|${r.akun_kredit_kode}|${r.nominal}|${r.kategori}`).sort();
  const lamaRows = (await db.execute('SELECT * FROM jurnal_transaksi')).rows.map((r) => `${r.tanggal}|${PETA_AKUN[Number(r.akun_debit_kode)]}|${PETA_AKUN[Number(r.akun_kredit_kode)]}|${r.nominal}|${r.kategori}`).sort();
  assert.deepEqual(baru, lamaRows);
});

test('transaksi tiga baris dipecah jadi pasangan yang jumlahnya sama', async () => {
  const db = await dbUji();
  await catatTransaksi(db, { jenis: 'saldo_awal', kas: 1002, nominal: 5_000_000 }, meta('s'));
  await catatTransaksi(db, { jenis: 'cicilan_pinjaman', kas: 1002, pokok: 700, bunga: 300 }, meta('c'));
  const c = (await jurnalBentukLama(db)).filter((r) => String(r.id).startsWith('c'));
  assert.deepEqual(c.map((r) => [r.akun_debit_kode, r.akun_kredit_kode, r.nominal]).sort(), [[2501, 1002, 700], [5010, 1002, 300]]);
});

test('coa bentuk lama memuat grup laporan dan kas', async () => {
  const db = await dbUji();
  const coa = await coaBentukLama(db);
  const bank = coa.find((a) => a.kode === 1002)!;
  assert.deepEqual([bank.grup_laporan, bank.tipe_akun, bank.saldo_normal], ['Kas & Bank', 'Aset', 'Debit']);
  assert.equal(coa.find((a) => a.kode === 4001)!.grup_laporan, 'Pendapatan Sewa');
});

test('payment bentuk lama: hanya tagihan lunas; tagihan belum lunas tidak dianggap sudah dibayar', async () => {
  const db = await siapLama();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P1', 'Uji', '5', '2026-01-01')");
  await db.execute("INSERT INTO invoice_sewa (no_inv, id_penghuni, nama, tanggal_pembayaran, periode_awal, periode_akhir, no_kamar, jumlah_bulan, grand_total, total_sewa, total_listrik) VALUES ('INV/1', 'P1', 'Uji', '2026-10-02', '2026-10-01', '2026-11-01', '5', 1, 1000000, 1000000, 0)");
  await salinRiwayat(db);
  await salinTagihan(db, { dpTerpakai: [], tanggal: '2026-12-15' });
  await dalamTransaksi(db, (tx) => terbitTagihan(tx, { nomor: 'INV/2', idPenghuni: 'P1', noKamar: '5', jenis: 'sewa', periodeAwal: '2026-12-01', jumlahBulan: 1, sewa: 1_000_000, tanggal: '2026-12-01', oleh: 'u' }));
  const p = await paymentBentukLama(db);
  assert.deepEqual(p.map((x) => [x.id_payment, x.status, x.periode_akhir, x.amount, x.payment_date]), [['INV/1', 'Paid', '2026-11-01', 1_000_000, '2026-10-02']]);
});

test('beban dimuka buku baru tersusun dari transaksi dan jadwal amortisasinya', async () => {
  const { bebanDimukaBaru } = await import('../dashboard/beban-dimuka-db');
  const { susunBebanDimuka } = await import('../dashboard/beban-dimuka');
  const db = await dbUji();
  await catatTransaksi(db, { jenis: 'saldo_awal', kas: 1002, nominal: 5_000_000 }, meta('s'));
  await catatTransaksi(db, { jenis: 'beban_dimuka', akun: 5001, kas: 1002, nominal: 900_000, jumlahBulan: 3 }, { ...meta('b'), keterangan: 'Asuransi' });
  const item = susunBebanDimuka(await bebanDimukaBaru(db), '2026-12-31');
  assert.equal(item.length, 1);
  assert.deepEqual([item[0].total, item[0].bulan, item[0].keterangan, item[0].akunBeban.length > 0], [900_000, 3, 'Asuransi', true]);
  await db.execute("INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, membalik_id, alasan, dibuat_oleh) VALUES ('BALIK-b', '2026-12-11', 'beban_dimuka', 'x', 'b', 'salah', 'u')");
  assert.equal(susunBebanDimuka(await bebanDimukaBaru(db), '2026-12-31').length, 0);
});

test('transaksi dashboard: arah uang menentukan jenis, pindah kas dan akrual internal tidak ikut', async () => {
  const { transaksiBentukLama } = await import('./bentuk-lama');
  const db = await dbUji();
  await catatTransaksi(db, { jenis: 'saldo_awal', kas: 1002, nominal: 5_000_000 }, meta('s'));
  await catatTransaksi(db, { jenis: 'pendapatan_lain', akun: 4006, kas: 1002, nominal: 100_000 }, { ...meta('m'), keterangan: 'listrik tambahan' });
  await catatTransaksi(db, { jenis: 'beban', akun: 5001, sumber: 1002, nominal: 40_000 }, { ...meta('k'), keterangan: 'token' });
  await catatTransaksi(db, { jenis: 'pindah_kas', dari: 1002, ke: 1001, nominal: 10 }, meta('p'));
  const t = await transaksiBentukLama(db);
  assert.equal(t.filter((x) => x.keterangan === 'uji').length, 1);
  assert.deepEqual(t.filter((x) => x.keterangan !== 'uji').map((x) => [x.keterangan, x.nominal, x.pendapatan]).sort(), [['listrik tambahan', 100_000, true], ['token', 40_000, false]]);
});
