import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUji } from './db-uji';
import { AkuntansiError, dalamTransaksi, saldoAkun } from './posting';
import { daftarKwitansi, saldoTagihan, terbitTagihan, terimaGabungan, terimaPembayaran, voidKwitansi, voidTagihan, type TagihanBaru } from './tagihan';

export async function siapTagihan(): Promise<Client> {
  const db = await dbUji();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P1', 'Uji', 'A1', '2026-01-01')");
  return db;
}
export const sewa = (ubah: Partial<TagihanBaru> = {}): TagihanBaru => ({
  nomor: 'INV-1', idPenghuni: 'P1', noKamar: 'A1', jenis: 'sewa', periodeAwal: '2026-12-01', jumlahBulan: 3,
  sewa: 3_000_000, listrik: 150_000, diskon: 100_000, tanggal: '2026-12-01', oleh: 'u', ...ubah
});
const terbit = (db: Client, t = sewa()) => dalamTransaksi(db, (tx) => terbitTagihan(tx, t));
const perBulan = async (db: Client, akun: number) =>
  (await db.execute({ sql: 'SELECT substr(t.tanggal, 1, 7) AS b, SUM(j.kredit) AS n FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id WHERE j.akun_kode = ? GROUP BY 1 ORDER BY 1', args: [akun] })).rows.map((r) => [r.b, Number(r.n)]);

test('sewa 3 bulan: piutang bersih, pendapatan per bulan, uang muka habis', async () => {
  const db = await siapTagihan();
  await terbit(db);
  assert.equal(await saldoAkun(db, 1003), 3_050_000);
  assert.deepEqual(await perBulan(db, 4001), [['2026-12', 1_000_000], ['2027-01', 1_000_000], ['2027-02', 1_000_000]]);
  assert.deepEqual(await perBulan(db, 4006), [['2026-12', 50_000], ['2027-01', 50_000], ['2027-02', 50_000]]);
  assert.equal(await saldoAkun(db, 4901), 100_000);
  assert.equal(await saldoAkun(db, 2004), 0);
  assert.equal((await db.execute('SELECT * FROM akt_transaksi_timpang')).rows.length, 0);
  assert.deepEqual((await saldoTagihan(db)).map((s) => [s.nomor, s.total, s.sisa, s.periodeAkhir]), [['INV-1', 3_050_000, 3_050_000, '2027-03-01']]);
});

test('pembulatan diserap bulan terakhir', async () => {
  const db = await siapTagihan();
  await terbit(db, sewa({ sewa: 100_000, listrik: 0, diskon: 0 }));
  assert.deepEqual((await perBulan(db, 4001)).map((x) => x[1]), [33_333, 33_333, 33_334]);
});

test('periode di tengah bulan dipecah per bulan kalender', async () => {
  const db = await siapTagihan();
  await terbit(db, sewa({ periodeAwal: '2026-12-22', jumlahBulan: 1, sewa: 3_100_000, listrik: 0, diskon: 0 }));
  assert.deepEqual(await perBulan(db, 4001), [['2026-12', 1_000_000], ['2027-01', 2_100_000]]);
});

test('denda langsung jadi pendapatan', async () => {
  const db = await siapTagihan();
  await terbit(db, { nomor: 'DND-1', idPenghuni: 'P1', noKamar: 'A1', jenis: 'denda', sewa: 0, denda: 50_000, tanggal: '2026-12-01', oleh: 'u' });
  assert.equal(await saldoAkun(db, 1003), 50_000);
  assert.equal(await saldoAkun(db, 4005), 50_000);
  assert.equal((await saldoTagihan(db, { idPenghuni: 'P1', terbuka: true }))[0].sisa, 50_000);
});

test('bulan terkunci: pengakuan pindah ke tanggal terbit', async () => {
  const db = await siapTagihan();
  await db.execute("INSERT INTO akt_periode_tutup (periode, dikunci_oleh) VALUES ('2026-11', 'u')");
  await terbit(db, sewa({ periodeAwal: '2026-11-01', jumlahBulan: 1, sewa: 500, listrik: 0, diskon: 0 }));
  assert.deepEqual(await perBulan(db, 4001), [['2026-12', 500]]);
});

test('nomor dipakai dua kali ditolak tanpa jurnal ganda', async () => {
  const db = await siapTagihan();
  await terbit(db);
  await assert.rejects(terbit(db), /sudah dipakai/);
  assert.equal(await saldoAkun(db, 1003), 3_050_000);
});

const M = { tanggal: '2026-12-10', lampiranId: 'f', oleh: 'u', hariIni: '2026-12-14' };
const batal = { alasan: 'salah', oleh: 'u', hariIni: '2026-12-14' };
async function siapBayar() {
  const db = await siapTagihan();
  await db.execute("INSERT INTO invoice_sewa (no_inv, id_penghuni, nama, no_kamar, grand_total) VALUES ('INV-1', 'P1', 'Uji', 'A1', 3050000)");
  const id = await terbit(db, sewa({ invoiceSewaId: 1 }));
  return { db, id };
}
const tglBayar = async (db: Client) => (await db.execute('SELECT tanggal_pembayaran AS t, void_pada AS v FROM invoice_sewa')).rows[0];
const bayar = (db: Client, id: number, idTrx: string, nominal: number, kas = 1002) => terimaPembayaran(db, { ...M, id: idTrx, tagihanId: id, kas, nominal });
const invalid = (e: unknown) => e instanceof AkuntansiError && e.kode === 'INVALID';

test('cicilan sampai lunas mengisi tanggal_pembayaran', async () => {
  const { db, id } = await siapBayar();
  assert.deepEqual(await bayar(db, id, 'b1', 1_000_000), { sisa: 2_050_000, sudahAda: false });
  assert.equal((await tglBayar(db)).t, null);
  assert.equal((await bayar(db, id, 'b2', 2_050_000)).sisa, 0);
  assert.equal((await tglBayar(db)).t, '2026-12-10');
  assert.equal(await saldoAkun(db, 1002), 3_050_000);
  assert.equal(await saldoAkun(db, 1003), 0);
});

test('lebih dari sisa, bukan kas, tanpa lampiran ditolak; kirim ulang tidak dobel', async () => {
  const { db, id } = await siapBayar();
  await assert.rejects(bayar(db, id, 'x', 3_050_001), invalid);
  await assert.rejects(bayar(db, id, 'x', 1, 1003), invalid);
  await assert.rejects(terimaPembayaran(db, { ...M, lampiranId: '', id: 'x', tagihanId: id, kas: 1002, nominal: 1 }), invalid);
  await bayar(db, id, 'b1', 1_000_000);
  assert.deepEqual(await bayar(db, id, 'b1', 1_000_000), { sisa: 2_050_000, sudahAda: true });
});

test('dua cicilan bersamaan tidak melebihi total', async () => {
  const { db, id } = await siapBayar();
  const hasil = await Promise.allSettled([bayar(db, id, 'a', 2_000_000), bayar(db, id, 'b', 2_000_000)]);
  assert.equal(hasil.filter((h) => h.status === 'fulfilled').length, 1);
  assert.equal((await saldoTagihan(db))[0].dibayar, 2_000_000);
});

test('void kwitansi mengembalikan sisa; void tagihan membalik semua jurnalnya', async () => {
  const { db, id } = await siapBayar();
  await bayar(db, id, 'b1', 3_050_000);
  await assert.rejects(voidTagihan(db, { ...batal, tagihanId: id }), invalid);
  await voidKwitansi(db, { ...batal, transaksiId: 'b1' });
  assert.equal((await saldoTagihan(db))[0].sisa, 3_050_000);
  assert.equal((await tglBayar(db)).t, null);
  await voidTagihan(db, { ...batal, tagihanId: id });
  for (const akun of [1003, 2004, 4001, 4006, 4901]) assert.equal(await saldoAkun(db, akun), 0, String(akun));
  assert.ok((await saldoTagihan(db))[0].voidPada);
  assert.ok((await tglBayar(db)).v);
});

test('denda lunas menutup sanksi, void membukanya lagi', async () => {
  const db = await siapTagihan();
  await db.execute('PRAGMA foreign_keys = OFF');
  await db.execute("INSERT INTO sanksi_penghuni (id, id_penghuni, pelanggaran_id, jenis, nama, denda) VALUES (7, 'P1', 1, 'langsung', 'uji', 50000)");
  const id = await terbit(db, { nomor: 'DND-7', idPenghuni: 'P1', noKamar: 'A1', jenis: 'denda', sewa: 0, denda: 50_000, tanggal: '2026-12-01', oleh: 'u' });
  const dibayar = async () => (await db.execute('SELECT dibayar_pada AS d FROM sanksi_penghuni')).rows[0].d;
  await bayar(db, id, 'b1', 50_000);
  assert.equal(await dibayar(), '2026-12-10');
  await voidKwitansi(db, { ...batal, transaksiId: 'b1' });
  assert.equal(await dibayar(), null);
});

test('nomor kwitansi berurut per tagihan dan tidak dipakai ulang setelah dibatalkan', async () => {
  const { db, id } = await siapBayar();
  await bayar(db, id, 'b1', 1_000_000);
  await bayar(db, id, 'b2', 500_000);
  assert.deepEqual((await daftarKwitansi(db)).map((k) => [k.transaksiId, k.nomor]), [['b1', 'INV-1-K1'], ['b2', 'INV-1-K2']]);
  const ket = async (i: string) => String((await db.execute({ sql: 'SELECT keterangan FROM akt_transaksi WHERE id = ?', args: [i] })).rows[0].keterangan);
  assert.equal(await ket('b1'), 'Terima sewa INV-1 kamar A1 · Kwitansi INV-1-K1');
  assert.equal(await ket('b2'), 'Terima sewa INV-1 kamar A1 · Kwitansi INV-1-K2');
  await voidKwitansi(db, { transaksiId: 'b1', alasan: 'salah', oleh: 'u', hariIni: '2026-12-14' });
  await bayar(db, id, 'b3', 700_000);
  assert.deepEqual((await daftarKwitansi(db)).map((k) => [k.transaksiId, k.nomor]), [['b2', 'INV-1-K2'], ['b3', 'INV-1-K3']]);
  assert.equal(await ket('b3'), 'Terima sewa INV-1 kamar A1 · Kwitansi INV-1-K3');
});

test('selisih kamar diakui per bulan', async () => {
  const db = await siapTagihan();
  await terbit(db, sewa({ nomor: 'SLSH-1', jenis: 'selisih_kamar', sewa: 600_000, listrik: 0, diskon: 0, keterangan: 'Upgrade A1 ke B2' }));
  assert.deepEqual(await perBulan(db, 4001), [['2026-12', 200_000], ['2027-01', 200_000], ['2027-02', 200_000]]);
  assert.equal(await saldoAkun(db, 2004), 0);
  assert.equal((await db.execute('SELECT keterangan AS k FROM akt_tagihan')).rows[0].k, 'Upgrade A1 ke B2');
  assert.equal((await db.execute("SELECT keterangan AS k FROM akt_transaksi WHERE id = 'TAG-SLSH-1'")).rows[0].k, 'Tagihan SLSH-1 kamar A1 · Upgrade A1 ke B2');
});

test('satu transfer melunasi sewa dan listrik tambahan', async () => {
  const { db, id } = await siapBayar();
  const listrik = await terbit(db, { nomor: 'LSTR-1', idPenghuni: 'P1', noKamar: 'A1', jenis: 'tambahan', sewa: 0, listrik: 75_000, tanggal: '2026-12-01', oleh: 'u' });
  const p = { ...M, id: 'g1', kas: 1002, bagian: [{ tagihanId: id, nominal: 3_050_000 }, { tagihanId: listrik, nominal: 75_000 }] };
  assert.deepEqual(await terimaGabungan(db, p), { sudahAda: false });
  assert.deepEqual(await terimaGabungan(db, p), { sudahAda: true });
  await assert.rejects(terimaGabungan(db, { ...p, bagian: [p.bagian[0]] }), invalid);
  assert.equal(await saldoAkun(db, 1002), 3_125_000);
  assert.equal(await saldoAkun(db, 1003), 0);
  assert.equal(await saldoAkun(db, 4006), 225_000);
  assert.equal((await tglBayar(db)).t, '2026-12-10');
  assert.equal((await db.execute("SELECT count(*) AS n FROM akt_transaksi WHERE jenis = 'terima_tagihan'")).rows[0].n, 1);
  assert.equal((await db.execute("SELECT keterangan AS k FROM akt_transaksi WHERE id = 'g1'")).rows[0].k, 'Terima sewa INV-1 + tambahan LSTR-1 kamar A1 · Kwitansi INV-1-K1, LSTR-1-K1');
  await voidKwitansi(db, { ...batal, transaksiId: 'g1' });
  assert.deepEqual((await saldoTagihan(db)).map((s) => s.sisa).sort((a, b) => a - b), [75_000, 3_050_000]);
});

test('transfer gabungan ditolak bila beda penghuni, dobel, atau melebihi sisa', async () => {
  const { db, id } = await siapBayar();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P2', 'Uji2', 'A2', '2026-01-01')");
  const lain = await terbit(db, { nomor: 'LSTR-2', idPenghuni: 'P2', noKamar: 'A2', jenis: 'tambahan', sewa: 0, listrik: 10_000, tanggal: '2026-12-01', oleh: 'u' });
  const coba = (bagian: { tagihanId: number; nominal: number }[]) => terimaGabungan(db, { ...M, id: 'g', kas: 1002, bagian });
  await assert.rejects(coba([{ tagihanId: id, nominal: 1 }, { tagihanId: lain, nominal: 1 }]), invalid);
  await assert.rejects(coba([{ tagihanId: id, nominal: 1 }, { tagihanId: id, nominal: 1 }]), invalid);
  await assert.rejects(coba([{ tagihanId: id, nominal: 3_050_001 }]), invalid);
  assert.equal(await saldoAkun(db, 1002), 0);
});

test('rincian cicilan: urut, dan pembayaran yang dibatalkan hilang', async () => {
  const { db, id } = await siapBayar();
  await bayar(db, id, 'c1', 1_000_000);
  await bayar(db, id, 'salah', 500_000);
  await voidKwitansi(db, { ...batal, transaksiId: 'salah' });
  await bayar(db, id, 'c2', 2_050_000);
  const r = await db.execute("SELECT jenis, nominal FROM akt_cicilan WHERE nomor = 'INV-1' ORDER BY id");
  assert.deepEqual(r.rows.map((x) => [x.jenis, Number(x.nominal)]), [['terima_tagihan', 1_000_000], ['terima_tagihan', 2_050_000]]);
});

test('jadwal cicilan: jatuh tempo dan nominal berikutnya mengikuti pembayaran, juga sesudah dibatalkan', async () => {
  const { db, id } = await siapBayar();
  const jadwal = [{ nominal: 1_000_000, jatuhTempo: '2026-12-10' }, { nominal: 1_000_000, jatuhTempo: '2027-01-10' }, { nominal: 1_050_000, jatuhTempo: '2027-02-10' }];
  const lihat = async () => (await db.execute('SELECT jatuh_tempo_cicilan AS j, nominal_cicilan AS n FROM akt_tagihan_saldo')).rows.map((r) => [r.j, r.n == null ? null : Number(r.n)])[0];
  const awal = (idTrx: string, j = jadwal) => terimaPembayaran(db, { ...M, id: idTrx, tagihanId: id, kas: 1002, nominal: 1_000_000, jadwal: j });
  await assert.rejects(awal('x', jadwal.slice(0, 2)), invalid);
  await assert.rejects(awal('x', [jadwal[0], jadwal[2], jadwal[1]]), invalid);
  await awal('k1');
  assert.deepEqual(await lihat(), ['2027-01-10', 1_000_000]);
  await assert.rejects(awal('x'), invalid);
  // Bayar sebagian cicilan ke-2: tanggalnya tetap, nominalnya tinggal kekurangannya.
  await bayar(db, id, 'k2', 400_000);
  assert.deepEqual(await lihat(), ['2027-01-10', 600_000]);
  await bayar(db, id, 'k3', 600_000);
  assert.deepEqual(await lihat(), ['2027-02-10', 1_050_000]);
  await voidKwitansi(db, { ...batal, transaksiId: 'k3' });
  assert.deepEqual(await lihat(), ['2027-01-10', 600_000]);
  await bayar(db, id, 'k4', 1_650_000);
  assert.deepEqual(await lihat(), [null, null]);
});
