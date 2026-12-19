import test from 'node:test';
import assert from 'node:assert/strict';
import { dalamTransaksi } from './posting';
import { terbitTagihan, terimaPembayaran, voidKwitansi } from './tagihan';
import { daftarPenghuni, riwayatPenghuni } from './riwayat';
import { siapTagihan, sewa } from './tagihan.test';

process.env.BUKU_BARU = '1';

const bayar = (db: Awaited<ReturnType<typeof siapTagihan>>, tagihanId: number, nominal: number, id: string, tanggal: string) =>
  terimaPembayaran(db, { id, tagihanId, kas: 1002, nominal, tanggal, lampiranId: 'bukti-0000000001', oleh: 'u', hariIni: '2027-02-01' });

test('riwayat penghuni: tagihan dengan saldo dan pembayarannya per tanggal', async () => {
  const db = await siapTagihan();
  const t = await dalamTransaksi(db, (tx) => terbitTagihan(tx, sewa()));
  await bayar(db, t, 1_000_000, '11111111-1111-4111-8111-111111111111', '2026-12-02');
  await bayar(db, t, 500_000, '22222222-2222-4222-8222-222222222222', '2026-12-10');

  const r = await riwayatPenghuni(db, 'P1');
  assert.equal(r.length, 1);
  assert.equal(r[0].dibayar, 1_500_000);
  assert.equal(r[0].sisa, r[0].total - 1_500_000);
  assert.deepEqual(r[0].pembayaran.map((p) => [p.tanggal, p.nominal]), [['2026-12-10', 500_000], ['2026-12-02', 1_000_000]]);
});

test('urutan: tagihan terbaru di atas', async () => {
  const db = await siapTagihan();
  await dalamTransaksi(db, (tx) => terbitTagihan(tx, sewa({ nomor: 'INV-1', periodeAwal: '2026-12-01', jumlahBulan: 1 })));
  await dalamTransaksi(db, (tx) => terbitTagihan(tx, sewa({ nomor: 'INV-2', periodeAwal: '2027-01-01', jumlahBulan: 1 })));
  assert.deepEqual((await riwayatPenghuni(db, 'P1')).map((t) => t.nomor), ['INV-2', 'INV-1']);
});

test('riwayat memuat masa sewa: awal dan hari terakhir (akhir yang tersimpan eksklusif)', async () => {
  const db = await siapTagihan();
  await dalamTransaksi(db, (tx) => terbitTagihan(tx, sewa({ periodeAwal: '2026-12-01', jumlahBulan: 3 })));
  const [r] = await riwayatPenghuni(db, 'P1');
  assert.equal(r.periodeAwal, '2026-12-01');
  assert.equal(r.periodeSelesai, '2027-02-28');
});

test('pembayaran yang di-void tidak tampil dan tidak dihitung', async () => {
  const db = await siapTagihan();
  const t = await dalamTransaksi(db, (tx) => terbitTagihan(tx, sewa()));
  await bayar(db, t, 1_000_000, '11111111-1111-4111-8111-111111111111', '2026-12-02');
  await voidKwitansi(db, { transaksiId: '11111111-1111-4111-8111-111111111111', alasan: 'salah catat', oleh: 'u', hariIni: '2026-12-03' });
  const [r] = await riwayatPenghuni(db, 'P1');
  assert.equal(r.dibayar, 0);
  assert.deepEqual(r.pembayaran, []);
});

test('riwayat hanya milik penghuni yang diminta', async () => {
  const db = await siapTagihan();
  await dalamTransaksi(db, (tx) => terbitTagihan(tx, sewa()));
  assert.deepEqual(await riwayatPenghuni(db, 'TIDAK-ADA'), []);
});

test('daftar penghuni: yang masih check-in lebih dulu', async () => {
  const db = await siapTagihan();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai, status) VALUES ('P0', 'Alumni', 'A2', '2025-01-01', 'Check-out')");
  await db.execute("UPDATE occupancy_history SET status = 'Check-in' WHERE id_penghuni = 'P1'");
  const d = await daftarPenghuni(db);
  assert.deepEqual(d.map((x) => x.id), ['P1', 'P0']);
});
