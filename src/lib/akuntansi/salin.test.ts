import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Client } from '@libsql/client';
import { dbUji } from './db-uji';
import { PETA_AKUN, bandingkan, salinRiwayat } from './salin';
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
  assert.equal(Object.keys(PETA_AKUN).length, 13);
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
