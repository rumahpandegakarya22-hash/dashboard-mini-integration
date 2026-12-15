import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUji } from './db-uji';
import { dalamTransaksi, saldoAkun } from './posting';
import { saldoTagihan, terbitTagihan } from './tagihan';
import { kembalikanDepositBaru, potongDeposit, potongDp, terimaDepositBaru, terimaDp } from './titipan';

const M = { tanggal: '2026-12-10', lampiranId: 'f', oleh: 'u' };
async function siap(): Promise<Client> {
  const db = await dbUji();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P1', 'Uji', 'A1', '2026-01-01')");
  return db;
}
const tagihan = (db: Client, nomor: string, denda: number) =>
  dalamTransaksi(db, (tx) => terbitTagihan(tx, { nomor, idPenghuni: 'P1', noKamar: 'A1', jenis: 'denda', sewa: 0, denda, tanggal: '2026-12-01', oleh: 'u' }));
const potong = (db: Client, id: number) => dalamTransaksi(db, (tx) => potongDp(tx, { tagihanId: id, idPenghuni: 'P1', tanggal: '2026-12-11', oleh: 'u' }));
async function dp(db: Client, nominal: number) {
  await db.execute("INSERT INTO invoice_dp (no_inv, id_penghuni, nama, no_kamar, grand_total) VALUES ('DP-1', 'P1', 'Uji', 'A1', 1)");
  await dalamTransaksi(db, (tx) => terimaDp(tx, { ...M, noInv: 'DP-1', noKamar: 'A1', kas: 1002, nominal }));
}

test('DP dipotong sekali', async () => {
  const db = await siap();
  await dp(db, 500_000);
  const id = await tagihan(db, 'T1', 1_000_000);
  assert.equal(await potong(db, id), 500_000);
  assert.equal(await potong(db, id), 0);
  assert.equal((await saldoTagihan(db))[0].sisa, 500_000);
  assert.equal(await saldoAkun(db, 2004), 0);
});

test('sisa DP dipakai tagihan berikutnya', async () => {
  const db = await siap();
  await dp(db, 1_200_000);
  assert.equal(await potong(db, await tagihan(db, 'T1', 1_000_000)), 1_000_000);
  assert.equal(await potong(db, await tagihan(db, 'T2', 1_000_000)), 200_000);
});

test('deposit: potong tunggakan dan kerusakan, sisanya dikembalikan sekali', async () => {
  const db = await siap();
  await db.execute('PRAGMA foreign_keys = OFF');
  await db.execute("INSERT INTO booking (no_booking, id_penghuni, nama_penyewa, kamar_no, tgl_masuk, status_booking) VALUES ('B1', 'P1', 'Uji', 1, '2026-01-01', 'Check-in')");
  await terimaDepositBaru(db, { ...M, noBooking: 'B1', nominal: 700_000, kas: 1002 });
  await assert.rejects(terimaDepositBaru(db, { ...M, noBooking: 'B1', nominal: 700_000, kas: 1002 }));
  assert.equal(Number((await db.execute('SELECT deposit FROM booking')).rows[0].deposit), 700_000);
  await tagihan(db, 'T1', 300_000);
  await db.execute("INSERT INTO kondisi_kamar (id, id_kamar, no_kamar, id_penghuni, status_checkout, deposit_dikembalikan) VALUES (5, 'A1', 1, 'P1', 'Disetujui', 300000)");
  await dalamTransaksi(db, (tx) => potongDeposit(tx, { kkId: 5, idPenghuni: 'P1', tanggal: '2026-12-11', oleh: 'u', nominal: 300_000, kerusakan: 100_000 }));
  assert.equal(await saldoAkun(db, 2005), 300_000);
  assert.equal((await saldoTagihan(db))[0].sisa, 0);
  assert.equal(await saldoAkun(db, 4005), 400_000);
  await kembalikanDepositBaru(db, { ...M, kkId: 5, kas: 1002 });
  assert.equal(await saldoAkun(db, 2005), 0);
  await assert.rejects(kembalikanDepositBaru(db, { ...M, kkId: 5, kas: 1002 }), /sudah/);
});

test('nomor DP berakhiran -2 tidak saling menghitung', async () => {
  const db = await siap();
  for (const no of ['DP/1', 'DP/1-2']) {
    await db.execute({ sql: "INSERT INTO invoice_dp (no_inv, id_penghuni, nama, no_kamar, grand_total) VALUES (?, 'P1', 'Uji', 'A1', 1)", args: [no] });
    await dalamTransaksi(db, (tx) => terimaDp(tx, { ...M, noInv: no, noKamar: 'A1', kas: 1002, nominal: 100_000 }));
  }
  assert.equal(await potong(db, await tagihan(db, 'T1', 500_000)), 200_000);
});
