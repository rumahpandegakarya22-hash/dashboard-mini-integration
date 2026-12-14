import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUji } from './db-uji';
import { dalamTransaksi, saldoAkun } from './posting';
import { saldoTagihan, terbitTagihan, type TagihanBaru } from './tagihan';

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
  assert.deepEqual((await saldoTagihan(db)).map((s) => [s.nomor, s.total, s.sisa, s.periodeAkhir]), [['INV-1', 3_050_000, 3_050_000, '2027-02-28']]);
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
