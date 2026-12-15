import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Client } from '@libsql/client';
import { dbUji } from './db-uji';
import { PETA_AKUN, akunTakDikenal, bandingkan, bandingkanBaris, salinRiwayat } from './salin';
import { catatTransaksi } from './posting';

export async function siapLama(): Promise<Client> {
  const db = await dbUji();
  await db.executeMultiple(fs.readFileSync('db/seed/awal.sql', 'utf8'));
  return db;
}
export const lama = (db: Client, debit: number, kredit: number, nominal: number, keterangan = 'uji', tanggal = '2026-04-10', kategori = 'Operasional') =>
  db.execute({
    sql: 'INSERT INTO jurnal_transaksi (tanggal, akun_debit_kode, akun_kredit_kode, nominal, keterangan, kategori) VALUES (?, ?, ?, ?, ?, ?)',
    args: [tanggal, debit, kredit, nominal, keterangan, kategori]
  });
const PASANGAN: [number, number, string][] = [
  [1103, 4101, 'sewa'], [1103, 2104, 'Terima DP kamar 1'], [2104, 4101, 'Pemakaian DP kamar 1'], [1103, 2105, 'sewa di muka'],
  [5101, 1103, 'listrik'], [5102, 1103, 'internet'], [5104, 1103, 'gaji'], [5127, 1103, 'servis'], [5129, 4101, 'diskon'],
  [6102, 1902, 'susut'], [1202, 1103, 'bangunan'], [1252, 1103, 'kulkas']
];
const jumlah = async (db: Client, sql: string) => Number((await db.execute(sql)).rows[0].c);

test('tiga belas pasangan akun disalin tanpa selisih', async () => {
  const db = await siapLama();
  for (const [d, k, ket] of PASANGAN) await lama(db, d, k, 1000, ket);
  await lama(db, 5101, 1103, 500, 'listrik', '2026-05-01', 'Non-Operasional');
  assert.deepEqual(await salinRiwayat(db), { disalin: PASANGAN.length + 1, dilewati: 0 });
  assert.deepEqual(await bandingkan(db), []);
  assert.equal(await jumlah(db, 'SELECT count(*) c FROM akt_transaksi_timpang'), 0);
  assert.equal(await jumlah(db, "SELECT count(*) c FROM akt_transaksi WHERE kategori = 'Non-Operasional'"), 1);
  assert.equal(Object.keys(PETA_AKUN).length, 21);
});

test('dijalankan dua kali', async () => {
  const db = await siapLama();
  await lama(db, 1103, 4101, 1000);
  await salinRiwayat(db);
  assert.deepEqual(await salinRiwayat(db), { disalin: 0, dilewati: 1 });
  assert.equal(await jumlah(db, 'SELECT count(*) c FROM akt_jurnal'), 2);
});

test('akun tak dikenal menghentikan semuanya', async () => {
  const db = await siapLama();
  await lama(db, 1103, 4101, 1000);
  await lama(db, 5106, 1103, 1000);
  await assert.rejects(salinRiwayat(db), /5106/);
  assert.equal(await jumlah(db, 'SELECT count(*) c FROM akt_transaksi'), 0);
});

test('2104 bukan DP menghentikan', async () => {
  const db = await siapLama();
  await lama(db, 1103, 4101, 1000);
  await lama(db, 1103, 2104, 1000, 'Terima deposit kamar 3');
  await assert.rejects(salinRiwayat(db), /2104/);
  assert.equal(await jumlah(db, 'SELECT count(*) c FROM akt_transaksi'), 0);
});

test('bandingkan menangkap selisih', async () => {
  const db = await siapLama();
  await lama(db, 1103, 4101, 1000);
  await salinRiwayat(db);
  await lama(db, 1103, 4101, 7, 'susulan', '2026-05-02');
  assert.deepEqual(await bandingkan(db), [
    { akun: 1002, bulan: '2026-05', lama: [7, 0], baru: [0, 0] },
    { akun: 4001, bulan: '2026-05', lama: [0, 7], baru: [0, 0] }
  ]);
});

test('saldo awal dan riwayat salinan tidak boleh sama-sama ada', async () => {
  const meta = { id: 's', tanggal: '2026-12-14', keterangan: 'uji', lampiranId: 'f', oleh: 'u', hariIni: '2026-12-14' };
  const saldo = { jenis: 'saldo_awal', kas: 1002, nominal: 5 } as const;
  const a = await siapLama();
  await lama(a, 1103, 4101, 1000);
  await salinRiwayat(a);
  await assert.rejects(catatTransaksi(a, saldo, meta), /riwayat/);
  const b = await siapLama();
  await lama(b, 1103, 4101, 1000);
  await catatTransaksi(b, saldo, meta);
  await assert.rejects(salinRiwayat(b), /[Ss]aldo awal/);
});

const orang = (db: Client) => db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P1', 'Budi Santoso', '5', '2026-01-01')");
const ket = async (db: Client) => String((await db.execute("SELECT keterangan FROM akt_transaksi WHERE id LIKE 'LAMA-%' ORDER BY id LIMIT 1")).rows[0].keterangan);

test('pasangan akun tambahan', async () => {
  const db = await siapLama();
  for (const [d, k] of [[1170, 1103], [1103, 1901], [1103, 1903], [1103, 1904], [1103, 4102], [6101, 1103], [6103, 1103], [6104, 1103]]) await lama(db, d, k, 100);
  await salinRiwayat(db);
  const akun = (await db.execute('SELECT DISTINCT akun_kode a FROM akt_jurnal ORDER BY 1')).rows.map((r) => Number(r.a));
  assert.deepEqual(akun, [1002, 1005, 1591, 1592, 1593, 4005, 5007]);
  assert.deepEqual(await bandingkan(db), []);
});

test('deposit jaminan 2104 (DEP-, DENDA-) ke 2005, DP tetap 2004', async () => {
  const db = await siapLama();
  await lama(db, 1103, 2104, 100, 'Terima deposit kamar 3');
  await lama(db, 1103, 2104, 100, 'Terima denda kamar 3');
  await lama(db, 1103, 2104, 100, 'Terima DP kamar 3');
  await db.execute("UPDATE jurnal_transaksi SET grup_id = 'DEP-1' WHERE id = 1");
  await db.execute("UPDATE jurnal_transaksi SET grup_id = 'DENDA-2' WHERE id = 2");
  await salinRiwayat(db);
  const kode = async (id: string) => Number((await db.execute({ sql: 'SELECT akun_kode a FROM akt_jurnal WHERE transaksi_id = ? AND kredit > 0', args: [id] })).rows[0].a);
  assert.deepEqual([await kode('LAMA-1'), await kode('LAMA-2'), await kode('LAMA-3')], [2005, 2005, 2004]);
});

test('nama penghuni diganti id_penghuni, tidak tersisa', async () => {
  const db = await siapLama();
  await orang(db);
  await lama(db, 1103, 2105, 100, 'Terima sewa 3 bln dimuka Budi Santoso KTD 5');
  await salinRiwayat(db);
  assert.equal(await ket(db), 'Terima sewa 3 bln dimuka P1 KTD 5');
  assert.deepEqual(await bandingkanBaris(db), []);
});

test('nama kembar di dua penghuni menghentikan penyalinan', async () => {
  const db = await siapLama();
  await orang(db);
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P2', 'Budi Santoso', '5', '2026-01-01')");
  await lama(db, 1103, 2105, 100, 'Terima sewa 3 bln dimuka Budi Santoso KTD 5');
  await assert.rejects(salinRiwayat(db), /Budi Santoso.*P1.*P2/s);
  assert.equal(await jumlah(db, 'SELECT count(*) c FROM akt_transaksi'), 0);
});

test('pemeriksaan gagal sebelum simpan: tidak ada yang tersimpan', async () => {
  const db = await siapLama();
  await lama(db, 1103, 4101, 1000);
  await assert.rejects(salinRiwayat(db, { sebelumPeriksa: (tx) => tx.execute('UPDATE jurnal_transaksi SET nominal = 999').then(() => {}) }), /tidak sama/);
  assert.equal(await jumlah(db, 'SELECT count(*) c FROM akt_transaksi'), 0);
});

test('bandingkanBaris menangkap dua baris bertukar tanggal di bulan yang sama', async () => {
  const db = await siapLama();
  await lama(db, 1103, 4101, 1000, 'a', '2026-04-01');
  await lama(db, 1103, 4101, 1000, 'b', '2026-04-20');
  await salinRiwayat(db);
  await db.execute("UPDATE jurnal_transaksi SET tanggal = CASE id WHEN 1 THEN '2026-04-20' ELSE '2026-04-01' END");
  assert.deepEqual(await bandingkan(db), []);
  assert.equal((await bandingkanBaris(db)).length, 2);
});

test('akunTakDikenal mendaftar kode, nama, dan jumlah baris', async () => {
  const db = await siapLama();
  await lama(db, 5106, 1103, 1000);
  await lama(db, 5106, 1103, 1000);
  const hasil = await akunTakDikenal(db);
  assert.equal(hasil.length, 1);
  assert.deepEqual([hasil[0].kode, hasil[0].baris], [5106, 2]);
  assert.ok(hasil[0].nama.length > 0);
});
