import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUji } from './db-uji';
import { bukuBesar, jurnalUmum, neracaSaldo } from './buku';
import { batalkanTransaksi, catatTransaksi } from './posting';

const meta = (id: string, tanggal: string) => ({ id, tanggal, keterangan: id, lampiranId: 'f', oleh: 'u', hariIni: '2026-12-14' });
async function siap() {
  const db = await dbUji();
  await catatTransaksi(db, { jenis: 'saldo_awal', kas: 1002, nominal: 1000 }, meta('awal', '2026-11-30'));
  await catatTransaksi(db, { jenis: 'beban', akun: 5001, sumber: 1002, nominal: 300 }, meta('listrik', '2026-12-01'));
  await catatTransaksi(db, { jenis: 'pendapatan_lain', akun: 4002, kas: 1002, nominal: 50 }, meta('laundry', '2026-12-02'));
  return db;
}
const desember = { dari: '2026-12-01', sampai: '2026-12-31' };

test('saldo awal buku besar memuat bulan sebelumnya', async () => {
  const b = await bukuBesar(await siap(), 1002, desember);
  assert.equal(b.saldoAwal, 1000);
  assert.equal(b.saldoAkhir, 750);
  assert.equal(b.baris.at(-1)?.saldo, b.saldoAkhir);
  assert.deepEqual(b.baris.map((x) => x.saldo), [700, 750]);
});

test('neraca saldo seimbang dan tanpa akun bersaldo nol', async () => {
  const n = await neracaSaldo(await siap(), '2026-12-31');
  assert.equal(n.totalDebit, n.totalKredit);
  assert.deepEqual(n.baris.map((x) => x.kode), [1002, 3001, 4002, 5001]);
});

test('jurnal umum memuat baris dan tanda dibatalkan', async () => {
  const db = await siap();
  await batalkanTransaksi(db, 'listrik', { alasan: 'salah', oleh: 'u', hariIni: '2026-12-14' });
  const j = await jurnalUmum(db, desember);
  assert.deepEqual(j.map((t) => [t.id, t.dibatalkan, t.membalikId]), [['listrik', true, null], ['laundry', false, null], ['BALIK-listrik', false, 'listrik']]);
  assert.deepEqual(j[0].baris, [{ akun: 5001, nama: 'Beban Listrik', debit: 300, kredit: 0 }, { akun: 1002, nama: 'Bank Operasional', debit: 0, kredit: 300 }]);
});
