import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { siapLama, lama } from './salin.test';
import { salinRiwayat } from './salin';
import { bandingkanTagihan, daftarDp, salinTagihan } from './salin-tagihan';
import { saldoAkun } from './posting';
import { voidKwitansi, voidTagihan } from './tagihan';
import { potongDp } from './titipan';
import { dalamTransaksi } from './posting';

const P = { dpTerpakai: [] as string[], tanggal: '2026-12-15' };
const n = async (db: Client, sql: string) => Number((await db.execute(sql)).rows[0].c);

async function dasar(db: Client) {
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P1', 'Budi Santoso', '5', '2026-01-01')");
}
const inv = (db: Client, noInv: string, o: { lunas?: string | null; total?: number; diskon?: number; void?: boolean } = {}) =>
  db.execute({
    sql: `INSERT INTO invoice_sewa (no_inv, id_penghuni, nama, tanggal_pembayaran, periode_awal, periode_akhir, no_kamar, jumlah_bulan, harga_sewa, total_sewa, total_listrik, diskon, pajak, grand_total, void_pada)
          VALUES (?, 'P1', 'Budi Santoso', ?, '2026-10-01', '2026-11-30', '5', 2, 500000, 1000000, 0, ?, 0, ?, ?)`,
    args: [noInv, o.lunas === undefined ? '2026-10-02' : o.lunas, o.diskon ?? 0, o.total ?? 1_000_000, o.void ? '2026-11-01' : null]
  });
const dp = (db: Client, noInv: string, jumlah = 300_000) =>
  db.execute({ sql: "INSERT INTO invoice_dp (no_inv, id_penghuni, nama, tanggal_pembayaran, no_kamar, grand_total) VALUES (?, 'P1', 'Budi Santoso', '2026-09-01', '5', ?)", args: [noInv, jumlah] });

test('invoice lunas jadi tagihan lunas, tanpa jurnal baru dan tanpa piutang', async () => {
  const db = await siapLama();
  await dasar(db);
  await inv(db, 'INV/1');
  await lama(db, 1103, 2105, 1_000_000, 'Terima sewa 2 bln dimuka Budi Santoso KTD 5');
  await salinRiwayat(db);
  const sebelum = await n(db, 'SELECT count(*) c FROM akt_jurnal');
  assert.deepEqual(await salinTagihan(db, P), { tagihan: 1, alokasi: 1, dp: 0, denda: 0 });
  assert.equal(await n(db, 'SELECT count(*) c FROM akt_jurnal'), sebelum);
  assert.equal(await n(db, "SELECT count(*) c FROM akt_tagihan_saldo WHERE sisa = 0 AND dibayar = 1000000 AND nomor = 'INV/1'"), 1);
  assert.equal(await saldoAkun(db, 1003), 0);
  assert.deepEqual(await bandingkanTagihan(db), []);
});

test('diskon: total tagihan sama dengan grand_total', async () => {
  const db = await siapLama();
  await dasar(db);
  await inv(db, 'INV/1', { diskon: 100_000, total: 900_000 });
  await salinRiwayat(db);
  await salinTagihan(db, P);
  assert.equal(await n(db, "SELECT total c FROM akt_tagihan WHERE nomor = 'INV/1'"), 900_000);
});

test('lunas tanpa catatan payment dianggap lunas; dua kali jalan tidak ganda', async () => {
  const db = await siapLama();
  await dasar(db);
  await inv(db, 'INV/1');
  await salinRiwayat(db);
  await salinTagihan(db, P);
  assert.deepEqual(await salinTagihan(db, P), { tagihan: 0, alokasi: 0, dp: 0, denda: 0 });
  assert.equal(await n(db, 'SELECT count(*) c FROM akt_tagihan'), 1);
  assert.equal(await n(db, 'SELECT count(*) c FROM akt_alokasi'), 1);
});

test('invoice belum lunas atau payment sebagian menghentikan penyalinan', async () => {
  const a = await siapLama();
  await dasar(a);
  await inv(a, 'INV/1', { lunas: null });
  await assert.rejects(salinTagihan(a, P), /INV\/1.*belum lunas/s);
  assert.equal(await n(a, 'SELECT count(*) c FROM akt_tagihan'), 0);
  const b = await siapLama();
  await dasar(b);
  await inv(b, 'INV/2');
  await b.execute("INSERT INTO payment (id_payment, id_penghuni, invoice_sewa_id, amount, status) VALUES ('PAY1', 'P1', 1, 500000, 'Partial')");
  await assert.rejects(salinTagihan(b, P), /PAY1/);
  assert.equal(await n(b, 'SELECT count(*) c FROM akt_tagihan'), 0);
});

test('invoice void ikut disalin sebagai tagihan batal', async () => {
  const db = await siapLama();
  await dasar(db);
  await inv(db, 'INV/1', { lunas: null, void: true });
  await salinTagihan(db, P);
  assert.equal(await n(db, "SELECT count(*) c FROM akt_tagihan WHERE nomor = 'INV/1' AND void_pada IS NOT NULL"), 1);
  assert.equal(await n(db, 'SELECT count(*) c FROM akt_alokasi'), 0);
});

test('DP: yang ditandai terpakai habis, sisanya bisa dipotong ke tagihan baru', async () => {
  const db = await siapLama();
  await dasar(db);
  await dp(db, 'DP/1');
  await dp(db, 'DP/2', 200_000);
  await lama(db, 1103, 2104, 300_000, 'Terima DP Budi Santoso KTD 5');
  await lama(db, 1103, 2104, 200_000, 'Terima DP Budi Santoso KTD 5');
  await salinRiwayat(db);
  assert.deepEqual((await daftarDp(db)).map((d) => d.noInv), ['DP/1', 'DP/2']);
  assert.deepEqual(await salinTagihan(db, { ...P, dpTerpakai: ['DP/1'] }), { tagihan: 0, alokasi: 0, dp: 1, denda: 0 });
  await db.execute("INSERT INTO akt_tagihan (nomor, id_penghuni, jenis, bruto, transaksi_id) SELECT 'BARU', 'P1', 'tambahan', 500000, id FROM akt_transaksi LIMIT 1");
  const potong = await dalamTransaksi(db, (tx) => potongDp(tx, { tagihanId: 1, idPenghuni: 'P1', tanggal: '2026-12-15', oleh: 'u' }));
  assert.equal(potong, 200_000);
});

test('DP yang ditandai tidak ada menghentikan penyalinan', async () => {
  const db = await siapLama();
  await dasar(db);
  await assert.rejects(salinTagihan(db, { ...P, dpTerpakai: ['DP/9'] }), /DP\/9/);
});

test('denda belum dibayar jadi tagihan baru bertanggal peralihan', async () => {
  const db = await siapLama();
  await dasar(db);
  await db.execute("INSERT INTO pelanggaran_peraturan (tanggal, id_penghuni, jenis, deskripsi) VALUES ('2026-12-01', 'P1', 'x', 'x')");
  await db.execute("INSERT INTO sanksi_penghuni (id_penghuni, pelanggaran_id, jenis, nama, denda, status) VALUES ('P1', 1, 'langsung', 'denda', 50000, 'belum_dilaksanakan')");
  assert.equal((await salinTagihan(db, P)).denda, 1);
  assert.equal(await saldoAkun(db, 1003), 50_000);
  assert.equal((await salinTagihan(db, P)).denda, 0);
  assert.deepEqual(await bandingkanTagihan(db), []);
});

test('selisih sebelum simpan: tidak ada tagihan tersimpan', async () => {
  const db = await siapLama();
  await dasar(db);
  await inv(db, 'INV/1');
  await assert.rejects(salinTagihan(db, P, { sebelumPeriksa: (tx) => tx.execute('UPDATE invoice_sewa SET grand_total = 7').then(() => {}) }), /tidak sama/);
  assert.equal(await n(db, 'SELECT count(*) c FROM akt_tagihan'), 0);
});

test('batalkan tagihan lama membalik jurnal riwayatnya', async () => {
  const db = await siapLama();
  await dasar(db);
  await inv(db, 'INV/1');
  for (const [d, k, ket] of [[1103, 2105, 'Terima sewa 2 bln dimuka Budi Santoso KTD 5'], [2105, 4101, 'Pengakuan sewa bln-1 Sewa Budi Santoso (5)'], [2105, 4101, 'Pengakuan sewa bln-2 Sewa Budi Santoso (5)']] as const) {
    await lama(db, d, k, d === 1103 ? 1_000_000 : 500_000, ket);
  }
  await db.execute("UPDATE jurnal_transaksi SET grup_id = 'INV/1'");
  await salinRiwayat(db);
  await salinTagihan(db, P);
  const p = { alasan: 'salah input', oleh: 'u', hariIni: '2026-12-15' };
  await assert.rejects(voidTagihan(db, { tagihanId: 1, ...p }), /kwitansi/);
  await voidKwitansi(db, { transaksiId: 'BAYARLAMA-1', ...p });
  await voidTagihan(db, { tagihanId: 1, ...p });
  assert.equal(await n(db, "SELECT count(*) c FROM akt_transaksi WHERE id LIKE 'BALIK-LAMA-%'"), 3);
  assert.equal(await saldoAkun(db, 1002), 0);
  assert.equal(await saldoAkun(db, 4001), 0);
  assert.equal(await n(db, "SELECT count(*) c FROM invoice_sewa WHERE void_pada IS NOT NULL"), 1);
});

test('batalkan kwitansi lama tanpa tautan jurnal ditolak', async () => {
  const db = await siapLama();
  await dasar(db);
  await inv(db, 'INV/1');
  await lama(db, 1103, 2105, 1_000_000, 'Terima sewa 2 bln dimuka Budi Santoso KTD 5');
  await salinRiwayat(db);
  await salinTagihan(db, P);
  await assert.rejects(voidKwitansi(db, { transaksiId: 'BAYARLAMA-1', alasan: 'x', oleh: 'u', hariIni: '2026-12-15' }), /penyesuaian/);
  assert.equal(await n(db, "SELECT count(*) c FROM akt_transaksi WHERE id LIKE 'BALIK-%'"), 0);
});
