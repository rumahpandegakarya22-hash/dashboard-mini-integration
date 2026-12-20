import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { dbUji } from './db-uji';
import { saldoAkun } from './posting';
import { saldoTagihan } from './tagihan';
import { catatDp, periodeBerikutnya, terbitSewa, type RawSewa } from './terbit-sewa';

const raw = (ubah: Partial<RawSewa> = {}): RawSewa => ({
  noInv: 'INV/1', nama: 'Uji', email: '', noKamar: 'A1', tipe: 'A', periodeAwal: '2026-12-01', periodeAkhir: '2027-01-01',
  lamaSewa: 1, sewaPerBulan: 1_000_000, listrikPerBulan: 0, dendaPerUnit: 0, jumlahDenda: 0,
  totalSewa: 1_000_000, totalListrik: 0, totalDenda: 0, subtotal: 1_000_000, diskon: 0, pajak: 0, grandTotal: 1_000_000, ...ubah
});
const P = { idPenghuni: 'P1', oleh: 'u', tanggal: '2026-12-10', hariIni: '2026-12-14' };
async function siap(): Promise<Client> {
  const db = await dbUji();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P1', 'Uji', 'A1', '2026-01-01')");
  return db;
}
const invoice = async (db: Client) => (await db.execute('SELECT no_inv, tanggal_pembayaran AS t FROM invoice_sewa ORDER BY id')).rows;

const cicil = (id: string) => ({
  id, kas: 1002, nominal: 400_000, lampiranId: 'f',
  jadwal: [{ nominal: 400_000, jatuhTempo: '2026-12-10' }, { nominal: 600_000, jatuhTempo: '2027-01-10' }]
});

test('terbit tanpa pembayaran atau cicilan tanpa jadwal ditolak tanpa menyisakan apa pun', async () => {
  const db = await siap();
  await assert.rejects(terbitSewa(db, raw(), P), /bersama pembayaran/);
  await assert.rejects(terbitSewa(db, raw(), { ...P, bayar: { id: 'b0', kas: 1002, nominal: 400_000, lampiranId: 'f' } }), /jadwal cicilan/);
  assert.equal((await invoice(db)).length, 0);
  assert.equal((await saldoTagihan(db)).length, 0);
});

test('cicilan: belum lunas, periode berikutnya maju, tumpang tindih ditolak', async () => {
  const db = await siap();
  assert.equal(await periodeBerikutnya(db, 'P1'), null);
  const r = await terbitSewa(db, raw(), { ...P, bayar: cicil('c1') });
  assert.equal(r.sisa, 600_000);
  assert.equal((await invoice(db))[0].t, null);
  assert.equal(await periodeBerikutnya(db, 'P1'), '2027-01-01');
  await assert.rejects(terbitSewa(db, raw({ noInv: 'INV/2', periodeAwal: '2026-12-15', periodeAkhir: '2027-01-15' }), { ...P, bayar: cicil('c2') }), /tumpang tindih/);
  await terbitSewa(db, raw({ noInv: 'INV/3', periodeAwal: '2027-01-01', periodeAkhir: '2027-02-01' }), { ...P, bayar: cicil('c3') });
});

test('bayar penuh langsung lunas; bayar di atas total tidak menerbitkan apa pun', async () => {
  const db = await siap();
  const bayar = { id: 'b1', kas: 1002, nominal: 1_000_000, lampiranId: 'f' };
  await assert.rejects(terbitSewa(db, raw(), { ...P, bayar: { ...bayar, nominal: 1_000_001 } }), /melebihi/);
  assert.equal((await invoice(db)).length, 0);
  assert.equal((await terbitSewa(db, raw(), { ...P, bayar })).sisa, 0);
  assert.equal((await invoice(db))[0].t, '2026-12-10');
});

test('DP hanya memotong tagihan sewa pertama; perpanjangan bulan berikutnya tidak dipotong', async () => {
  const db = await siap();
  await catatDp(db, { noInv: 'DP/1', nama: 'Uji', email: '', noKamar: 'A1', tipe: 'A', hargaKamar: 1_000_000, subtotal: 500_000, diskon: 0, pajak: 0, grandTotal: 500_000 },
    { oleh: 'u', tanggal: '2026-12-01', kas: 1002, lampiranId: 'f' });
  const penuh = (id: string) => ({ id, kas: 1002, nominal: 1_000_000, lampiranId: 'f' });
  // Tagihan pertama terbit tanpa DP tertaut (DP belum dipilih), lalu DP tertaut ke penghuni.
  await terbitSewa(db, raw(), { ...P, bayar: penuh('b1') });
  await db.execute("UPDATE invoice_dp SET id_penghuni = 'P1' WHERE no_inv = 'DP/1'");
  const r = await terbitSewa(db, raw({ noInv: 'INV/2', periodeAwal: '2027-01-01', periodeAkhir: '2027-02-01' }), { ...P, bayar: penuh('b2') });
  assert.equal(r.sisa, 0);
  assert.equal(await saldoAkun(db, 2004), 500_000, 'DP tidak boleh terpakai di tagihan kedua');
  const pakai = await db.execute("SELECT COUNT(*) AS c FROM akt_transaksi WHERE jenis = 'potong_dp'");
  assert.equal(Number(pakai.rows[0].c), 0);
});

test('memilih DP pada tagihan sewa yang bukan pertama ditolak tanpa menyisakan apa pun', async () => {
  const db = await siap();
  await catatDp(db, { noInv: 'DP/1', nama: 'Uji', email: '', noKamar: 'A1', tipe: 'A', hargaKamar: 1_000_000, subtotal: 500_000, diskon: 0, pajak: 0, grandTotal: 500_000 },
    { oleh: 'u', tanggal: '2026-12-01', kas: 1002, lampiranId: 'f' });
  const penuh = (id: string) => ({ id, kas: 1002, nominal: 1_000_000, lampiranId: 'f' });
  await terbitSewa(db, raw(), { ...P, bayar: penuh('b1') });
  await assert.rejects(
    terbitSewa(db, raw({ noInv: 'INV/2', periodeAwal: '2027-01-01', periodeAkhir: '2027-02-01' }), { ...P, dp: 'DP/1', bayar: penuh('b2') }),
    /tagihan sewa pertama/
  );
  assert.equal((await invoice(db)).length, 1);
  assert.equal(await saldoAkun(db, 2004), 500_000);
});

test('DP yang dipilih ditautkan lalu dipotong', async () => {
  const db = await siap();
  await catatDp(db, { noInv: 'DP/1', nama: 'Uji', email: '', noKamar: 'A1', tipe: 'A', hargaKamar: 1_000_000, subtotal: 500_000, diskon: 0, pajak: 0, grandTotal: 500_000 },
    { oleh: 'u', tanggal: '2026-12-01', kas: 1002, lampiranId: 'f' });
  assert.equal(await saldoAkun(db, 2004), 500_000);
  const r = await terbitSewa(db, raw(), { ...P, dp: 'DP/1', bayar: { id: 'b1', kas: 1002, nominal: 500_000, lampiranId: 'f' } });
  assert.equal(r.sisa, 0);
  assert.equal((await saldoTagihan(db))[0].dibayar, 1_000_000);
  assert.equal(await saldoAkun(db, 2004), 0);
});
