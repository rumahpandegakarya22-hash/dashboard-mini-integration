import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrasi } from '../db/migrasi';
import { turso } from '../core/turso';
import { tambahAkun } from '../akuntansi/akun';
import { salinRiwayat } from '../akuntansi/salin';
import { catatTransaksi, batalkanTransaksi } from '../akuntansi/posting';
import { buildArusKas, buildLabaRugi, buildNeraca, type Baris } from './generator';

process.env.TURSO_DATABASE_URL = `file:${path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lap-')), 'uji.db').split(path.sep).join('/')}`;

const BULAN = [['2026-04-01', '2026-04-30'], ['2026-05-01', '2026-05-31']] as const;
const PASANGAN: [number, number, number, string][] = [
  [1103, 4101, 9000000, 'sewa'], [1103, 2104, 700000, 'Terima DP kamar 1'], [2104, 4101, 400000, 'Pemakaian DP kamar 1'], [1103, 2105, 300000, 'sewa di muka'],
  [5101, 1103, 120000, 'listrik'], [5102, 1103, 90000, 'internet'], [5104, 1103, 800000, 'gaji'], [5127, 1103, 50000, 'servis'], [5129, 4101, 25000, 'diskon'],
  [6102, 1902, 10000, 'susut'], [1202, 1103, 2000000, 'bangunan'], [1252, 1103, 600000, 'kulkas']
];

before(async () => {
  const db = turso();
  await migrasi(db);
  await db.executeMultiple(fs.readFileSync('db/seed/awal.sql', 'utf8'));
  for (const bulan of ['2026-04', '2026-05']) {
    for (const [d, k, n, ket] of PASANGAN) {
      await db.execute({
        sql: "INSERT INTO jurnal_transaksi (tanggal, akun_debit_kode, akun_kredit_kode, nominal, keterangan, kategori) VALUES (?, ?, ?, ?, ?, 'Operasional')",
        args: [`${bulan}-10`, d, k, n, ket]
      });
    }
  }
  await salinRiwayat(db);
});

async function dariSumber<T>(baru: boolean, kerja: () => Promise<T>): Promise<T> {
  process.env.BUKU_BARU = baru ? '1' : '';
  try { return await kerja(); } finally { process.env.BUKU_BARU = ''; }
}
const nilai = (baris: Baris[], label: string) => baris.find((b) => b.label === label)?.nilai ?? 0;
async function ringkas(dari: string, sampai: string) {
  const lr = (await buildLabaRugi(dari, sampai)).baris;
  const ak = (await buildArusKas(dari, sampai)).baris;
  const n = (await buildNeraca(sampai)).sisi;
  return {
    pendapatan: nilai(lr, 'Total Pendapatan'),
    beban: nilai(lr, 'Beban Perbaikan & Perawatan (HPP)') + nilai(lr, 'Total Beban Operasional') + nilai(lr, 'Total Beban Non-Operasional'),
    laba: nilai(lr, 'LABA BERSIH'),
    kasAwal: nilai(ak, 'Arus Kas Awal Periode'), kasAkhir: nilai(ak, 'Arus Kas Akhir Periode'),
    aset: nilai(n.kiri, 'TOTAL ASET'), kewajiban: nilai(n.kanan, 'Total Kewajiban'), ekuitas: nilai(n.kanan, 'Total Ekuitas')
  };
}

test('laporan lama dan baru sama', async () => {
  for (const [dari, sampai] of BULAN) {
    const lama = await dariSumber(false, () => ringkas(dari, sampai));
    const baru = await dariSumber(true, () => ringkas(dari, sampai));
    assert.deepEqual(baru, lama, dari);
    assert.equal(baru.aset, baru.kewajiban + baru.ekuitas, dari);
    assert.notEqual(baru.laba, 0);
  }
});

test('penyusutan satu baris dan DP dihitung penerimaan sewa', async () => {
  const [dari, sampai] = BULAN[0];
  const lr = await dariSumber(true, async () => (await buildLabaRugi(dari, sampai)).baris);
  assert.equal(nilai(lr, 'Beban Penyusutan'), 10000);
  assert.equal(nilai(lr, 'Listrik'), 120000);
  assert.equal(lr.some((b) => b.label === 'Penyusutan Elektronik'), false);
  const lama = await dariSumber(false, async () => (await buildArusKas(dari, sampai)).baris);
  const baru = await dariSumber(true, async () => (await buildArusKas(dari, sampai)).baris);
  assert.equal(nilai(lama, 'Titipan Deposit & Pajak (bersih)'), 700000);
  assert.equal(nilai(baru, 'Titipan Deposit & Pajak (bersih)'), 0);
  assert.equal(nilai(baru, 'Penerimaan Sewa Kamar'), nilai(lama, 'Penerimaan Sewa Kamar') + 700000);
});

test('bulan kosong nol', async () => {
  const r = await dariSumber(true, () => ringkas('2025-01-01', '2025-01-31'));
  assert.deepEqual(r, { pendapatan: 0, beban: 0, laba: 0, kasAwal: 0, kasAkhir: 0, aset: 0, kewajiban: 0, ekuitas: 0 });
});

test('akun buatan pengguna ikut terjumlah; pembatalan mengurangi pengeluaran semula', async () => {
  const db = turso();
  const meta = (id: string) => ({ id, tanggal: '2026-06-05', keterangan: id, lampiranId: 'f', oleh: 'u', hariIni: '2026-12-14', tetapSimpan: true });
  const beban = await tambahAkun(db, { nama: 'Beban Satpam', kelompok: 'Beban', arusKas: 'Operasi', kasBank: false });
  const pendapatan = await tambahAkun(db, { nama: 'Pendapatan Kantin', kelompok: 'Pendapatan', arusKas: 'Operasi', kasBank: false });
  const piutang = await tambahAkun(db, { nama: 'Piutang Karyawan', kelompok: 'Aset', arusKas: 'Operasi', kasBank: false });
  await catatTransaksi(db, { jenis: 'beban', akun: beban, sumber: 1002, nominal: 1000 }, meta('satpam'));
  await catatTransaksi(db, { jenis: 'pendapatan_lain', akun: pendapatan, kas: 1002, nominal: 5000 }, meta('kantin'));
  await db.execute("INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, sumber, dibuat_oleh) VALUES ('pinjam', '2026-06-06', 'uji', 'uji', 'sistem', 'u')");
  await db.execute({ sql: "INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES ('pinjam', ?, 300, 0), ('pinjam', 1002, 0, 300)", args: [piutang] });
  await catatTransaksi(db, { jenis: 'beban', akun: 5001, sumber: 1002, nominal: 77 }, meta('salah'));
  await batalkanTransaksi(db, 'salah', { alasan: 'x', oleh: 'u', hariIni: '2026-06-07' });

  await dariSumber(true, async () => {
    const r = await ringkas('2026-06-01', '2026-06-30');
    assert.equal(r.laba, 4000);
    assert.equal(r.aset, r.kewajiban + r.ekuitas);
    assert.equal(r.kasAkhir - r.kasAwal, 3700);
    const ak = (await buildArusKas('2026-06-01', '2026-06-30')).baris;
    assert.equal(nilai(ak, 'Penerimaan Tambahan'), 5000);
    assert.equal(nilai(ak, 'Pembayaran Operasional Lainnya'), -1300);
    assert.equal(nilai((await buildNeraca('2026-06-30')).sisi.kiri, 'Aset Lancar Lain'), 300);
  });
});
