import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUji } from './db-uji';
import { AkuntansiError, balikTransaksi, batalkanTransaksi, catatTransaksi, dalamTransaksi, saldoAkun, tulisTransaksi, type Meta, type TransaksiSistem } from './posting';

const meta = (id: string, ubah: Partial<Meta> = {}): Meta =>
  ({ id, tanggal: '2026-12-14', keterangan: 'uji', lampiranId: 'f1', oleh: 'u', hariIni: '2026-12-14', ...ubah });
const galat = (kode: string) => (e: unknown) => e instanceof AkuntansiError && e.kode === kode;
const listrik = (nominal = 500_000) => ({ jenis: 'beban', akun: 5001, sumber: 1002, nominal }) as const;

async function siap() {
  const db = await dbUji();
  await catatTransaksi(db, { jenis: 'saldo_awal', kas: 1002, nominal: 1_000_000 }, meta('awal'));
  return db;
}
const jumlah = async (db: Awaited<ReturnType<typeof dbUji>>) => Number((await db.execute('SELECT count(*) c FROM akt_jurnal')).rows[0].c);

test('beban tersimpan seimbang', async () => {
  const db = await siap();
  await catatTransaksi(db, listrik(), meta('a'));
  assert.equal(await saldoAkun(db, 1002), 500_000);
  assert.equal(await saldoAkun(db, 5001), 500_000);
  assert.equal((await db.execute('SELECT * FROM akt_transaksi_timpang')).rows.length, 0);
});

test('id yang sama tidak tersimpan dua kali', async () => {
  const db = await siap();
  await catatTransaksi(db, listrik(), meta('a'));
  const n = await jumlah(db);
  assert.equal((await catatTransaksi(db, listrik(), meta('a'))).sudahAda, true);
  assert.equal(await jumlah(db), n);
});

test('mirip ditolak kecuali dikonfirmasi', async () => {
  const db = await siap();
  await catatTransaksi(db, listrik(100), meta('a'));
  await assert.rejects(catatTransaksi(db, listrik(100), meta('b')), galat('MIRIP'));
  assert.equal((await catatTransaksi(db, listrik(100), meta('b', { tetapSimpan: true }))).sudahAda, false);
});

test('kas tidak boleh minus', async () => {
  const db = await siap();
  const n = await jumlah(db);
  await assert.rejects(catatTransaksi(db, { jenis: 'prive', kas: 1002, nominal: 2_000_000 }, meta('a')), galat('KAS_MINUS'));
  assert.equal(await jumlah(db), n);
});

test('batalkan pemasukan yang sudah terpakai ditolak', async () => {
  const db = await siap();
  await catatTransaksi(db, listrik(), meta('a'));
  await assert.rejects(batalkanTransaksi(db, 'awal', { alasan: 'salah', oleh: 'u', hariIni: '2026-12-14', bolehSaldoAwal: true }), galat('KAS_MINUS'));
});

test('pembatalan membalik saldo', async () => {
  const db = await siap();
  await catatTransaksi(db, listrik(), meta('a'));
  const { idPembalik } = await batalkanTransaksi(db, 'a', { alasan: 'salah nominal', oleh: 'u', hariIni: '2026-12-14' });
  assert.equal(await saldoAkun(db, 5001), 0);
  assert.equal(await saldoAkun(db, 1002), 1_000_000);
  const r = (await db.execute({ sql: 'SELECT alasan, membalik_id FROM akt_transaksi WHERE id = ?', args: [idPembalik] })).rows[0];
  assert.deepEqual([r.alasan, r.membalik_id], ['salah nominal', 'a']);
});

test('tidak bisa batal dua kali atau batal pembalik', async () => {
  const db = await siap();
  await catatTransaksi(db, listrik(), meta('a'));
  const p = { alasan: 'x', oleh: 'u', hariIni: '2026-12-14' };
  const { idPembalik } = await batalkanTransaksi(db, 'a', p);
  await assert.rejects(batalkanTransaksi(db, 'a', p), galat('SUDAH_BATAL'));
  await assert.rejects(batalkanTransaksi(db, idPembalik, p), galat('SUDAH_BATAL'));
});

test('periode terkunci dan masa depan ditolak', async () => {
  const db = await siap();
  await db.execute("INSERT INTO akt_periode_tutup (periode, dikunci_oleh) VALUES ('2026-11', 'u')");
  await assert.rejects(catatTransaksi(db, listrik(), meta('a', { tanggal: '2026-11-30' })), galat('TERKUNCI'));
  await assert.rejects(catatTransaksi(db, listrik(), meta('b', { tanggal: '2026-12-15' })), galat('INVALID'));
});

test('tanpa lampiran ditolak', async () => {
  const db = await siap();
  await assert.rejects(catatTransaksi(db, listrik(), meta('a', { lampiranId: '' })), galat('INVALID'));
});

test('akun salah peran ditolak', async () => {
  const db = await siap();
  await assert.rejects(catatTransaksi(db, { jenis: 'beban', akun: 1003, sumber: 1002, nominal: 1 }, meta('a')), galat('INVALID'));
  await assert.rejects(catatTransaksi(db, { jenis: 'beban', akun: 5001, sumber: 1003, nominal: 1 }, meta('b')), galat('INVALID'));
  await assert.rejects(catatTransaksi(db, { jenis: 'bayar_utang', akun: 2004, kas: 1002, nominal: 1 }, meta('c')), galat('INVALID'));
  await assert.rejects(catatTransaksi(db, { jenis: 'pendapatan_lain', akun: 4001, kas: 1002, nominal: 1 }, meta('d')), galat('INVALID'));
});

test('saldo awal hanya sekali per akun kas', async () => {
  const db = await siap();
  await assert.rejects(catatTransaksi(db, { jenis: 'saldo_awal', kas: 1002, nominal: 5 }, meta('a')), galat('INVALID'));
  await catatTransaksi(db, { jenis: 'saldo_awal', kas: 1001, nominal: 5 }, meta('b'));
});

test('beban penyusutan tidak bisa dicatat manual', async () => {
  const db = await siap();
  await assert.rejects(catatTransaksi(db, { jenis: 'beban', akun: 5007, sumber: 1002, nominal: 1 }, meta('a')), galat('INVALID'));
});

test('id sama dengan isi berbeda ditolak, bukan dianggap tersimpan', async () => {
  const db = await siap();
  await catatTransaksi(db, listrik(), meta('a'));
  await assert.rejects(catatTransaksi(db, listrik(600_000), meta('a')), galat('INVALID'));
  await assert.rejects(catatTransaksi(db, listrik(), meta('a', { tanggal: '2026-12-13' })), galat('INVALID'));
});

test('saldo awal hanya bisa dibatalkan yang berhak', async () => {
  const db = await siap();
  await assert.rejects(batalkanTransaksi(db, 'awal', { alasan: 'x', oleh: 'u', hariIni: '2026-12-14' }), galat('INVALID'));
});

const sistem = (id: string, ubah: Partial<TransaksiSistem> = {}): TransaksiSistem => ({
  id, tanggal: '2026-12-14', jenis: 'akui_pendapatan', keterangan: 'uji', oleh: 'u',
  baris: [{ akun: 2004, debit: 100, kredit: 0 }, { akun: 4001, debit: 0, kredit: 100 }], ...ubah
});

test('jurnal sistem: timpang ditolak, kepala saja boleh, id sama tidak dobel', async () => {
  const db = await siap();
  await assert.rejects(dalamTransaksi(db, (tx) => tulisTransaksi(tx, sistem('a', { baris: [{ akun: 2004, debit: 1, kredit: 0 }] }))), galat('INVALID'));
  assert.equal(await dalamTransaksi(db, (tx) => tulisTransaksi(tx, sistem('kepala', { baris: [] }))), true);
  assert.equal(await dalamTransaksi(db, (tx) => tulisTransaksi(tx, sistem('b'))), true);
  const n = await jumlah(db);
  assert.equal(await dalamTransaksi(db, (tx) => tulisTransaksi(tx, sistem('b'))), false);
  assert.equal(await jumlah(db), n);
});

test('jenis milik modul tidak bisa dibatalkan dari daftar umum', async () => {
  const db = await siap();
  await dalamTransaksi(db, (tx) => tulisTransaksi(tx, sistem('t', { jenis: 'terima_tagihan' })));
  await assert.rejects(batalkanTransaksi(db, 't', { alasan: 'x', oleh: 'u', hariIni: '2026-12-14' }), galat('INVALID'));
});

test('pembalik jurnal masa depan memakai tanggal aslinya', async () => {
  const db = await siap();
  await dalamTransaksi(db, (tx) => tulisTransaksi(tx, sistem('d', { tanggal: '2027-01-05' })));
  const id = await dalamTransaksi(db, (tx) => balikTransaksi(tx, 'd', { alasan: 'x', oleh: 'u', hariIni: '2026-12-14' }));
  assert.equal((await db.execute({ sql: 'SELECT tanggal FROM akt_transaksi WHERE id = ?', args: [id] })).rows[0].tanggal, '2027-01-05');
});

test('bayar di muka: amortisasi per bulan, bulan terakhir menyerap sisa; batal membalik semuanya', async () => {
  const db = await siap();
  await catatTransaksi(db, { jenis: 'modal', akun: 3001, kas: 1002, nominal: 1_000_000 }, meta('m'));
  await catatTransaksi(db, { jenis: 'beban_dimuka', akun: 5001, kas: 1002, nominal: 1_000_000, jumlahBulan: 3 }, meta('dm'));
  const r = await db.execute("SELECT t.tanggal, t.jenis, t.sumber, j.debit FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id WHERE t.id LIKE 'AMT-dm-%' AND j.debit > 0 ORDER BY t.id");
  assert.deepEqual(r.rows.map((x) => [x.tanggal, x.debit]), [['2026-12-31', 333_333], ['2027-01-31', 333_333], ['2027-02-28', 333_334]]);
  assert.equal(r.rows[0].sumber, 'sistem');
  assert.equal(await saldoAkun(db, 1005), 0);
  assert.equal(await saldoAkun(db, 5001), 1_000_000);
  await assert.rejects(batalkanTransaksi(db, 'AMT-dm-1', { alasan: 'x', oleh: 'u', hariIni: '2026-12-14' }), galat('INVALID'));
  await batalkanTransaksi(db, 'dm', { alasan: 'salah', oleh: 'u', hariIni: '2026-12-14' });
  assert.equal(await saldoAkun(db, 1005), 0);
  assert.equal(await saldoAkun(db, 5001), 0);
  assert.equal(await saldoAkun(db, 1002), 2_000_000);
});

test('bayar di muka 1 bulan ditolak', async () => {
  const db = await siap();
  await assert.rejects(catatTransaksi(db, { jenis: 'beban_dimuka', akun: 5001, kas: 1002, nominal: 100, jumlahBulan: 1 }, meta('x')), galat('INVALID'));
});
