import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrasi } from '../../db/migrasi';
import { turso } from '../../core/turso';
import { salinRiwayat } from '../../akuntansi/salin';
import { barisLaporan, diskonPerBulan } from '../../laporan/sumber';
import { ambilAnalitik } from '../../analitik/ambil';
import { ambilKinerjaKeuangan, ambilTransaksiJurnal } from './keuangan';
import { ambilKpiLaporan } from './kpi';
import type { Periode } from '../types';

process.env.TURSO_DATABASE_URL = `file:${path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blap-')), 'uji.db').split(path.sep).join('/')}`;

const PERIODE = [
  { kode: '2026-04', dari: '2026-04-01', sampai: '2026-04-30', label: 'April 2026' },
  { kode: '2026-05', dari: '2026-05-01', sampai: '2026-05-31', label: 'Mei 2026' }
] as Periode[];
const DIBUAT = new Date('2026-12-14T03:00:00Z');

before(async () => {
  const db = turso();
  await migrasi(db);
  await db.executeMultiple(fs.readFileSync('db/seed/awal.sql', 'utf8'));
  const baris: [number, number, number, string, string, string][] = [
    [1103, 4101, 9000000, 'sewa', '05', 'Operasional'], [1103, 2104, 700000, 'Terima DP kamar 1', '06', 'Operasional'],
    [5101, 1103, 120000, 'listrik', '07', 'Operasional'], [5104, 1103, 800000, 'gaji', '07', 'Operasional'],
    [5129, 4101, 25000, 'diskon', '08', 'Operasional'], [6102, 1902, 10000, 'susut', '28', 'Non-Operasional'],
    [1252, 1103, 600000, 'kulkas', '09', 'Operasional']
  ];
  for (const bulan of ['2026-04', '2026-05']) {
    for (const [d, k, n, ket, hari, kategori] of baris) {
      await db.execute({
        sql: 'INSERT INTO jurnal_transaksi (tanggal, akun_debit_kode, akun_kredit_kode, nominal, keterangan, kategori) VALUES (?, ?, ?, ?, ?, ?)',
        args: [`${bulan}-${hari}`, d, k, n, ket, kategori]
      });
    }
  }
  await salinRiwayat(db);
});

async function dariSumber<T>(baru: boolean, kerja: () => Promise<T>): Promise<T> {
  process.env.BUKU_BARU = baru ? '1' : '';
  try { return await kerja(); } finally { process.env.BUKU_BARU = ''; }
}
const sama = async (kerja: () => Promise<unknown>) => assert.deepEqual(await dariSumber(true, kerja), await dariSumber(false, kerja));

test('daftar jurnal: jumlah dan nominal sama, nama akun baru', async () => {
  for (const p of PERIODE) {
    await sama(async () => (await ambilTransaksiJurnal(p)).map((t) => [t.tanggal, t.keterangan, t.nominal]));
  }
  const baru = await dariSumber(true, () => ambilTransaksiJurnal(PERIODE[0]));
  assert.deepEqual([baru[0].debit, baru[0].kredit], ['Bank Operasional', 'Pendapatan Sewa Kamar']);
});

test('laporan keuangan bulanan: angka, kategori, dan kas harian sama', async () => {
  for (const p of PERIODE) {
    await sama(async () => {
      const d = await ambilKinerjaKeuangan(p, DIBUAT);
      return [d.pendapatan, d.beban, d.nonOperasional, d.laba, d.kasMasuk, d.kasKeluar, d.arusBersih, d.jumlahTransaksi, d.perKategori, d.harianKas];
    });
  }
});

test('KPI dan diskon sama', async () => {
  for (const p of PERIODE) {
    await sama(async () => {
      const d = await ambilKpiLaporan(p, DIBUAT, 'admin_finance');
      return [d.pendapatan, d.pendapatanSewa, d.diskon, d.beban, d.laba];
    });
    await sama(() => diskonPerBulan(p.dari, p.sampai));
  }
});

test('grafik analitik sama selain nama akun', async () => {
  await sama(async () => JSON.parse(JSON.stringify((await ambilAnalitik('2026-05', 3, DIBUAT)).grafik, (k, v) => (k === 'nama' || k === 'kolom' ? undefined : v))));
  assert.equal(barisLaporan({ kode: 5010, kelompok: 'Beban', kas_bank: 0, induk_kode: null, arus_kas: 'Operasi' }).kode, 5107);
});
