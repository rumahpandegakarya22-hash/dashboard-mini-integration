import test from 'node:test';
import assert from 'node:assert/strict';
import { invUji } from '../inventory-nota.test';
import { dbUji } from './db-uji';
import { AkuntansiError, batalkanTransaksi, catatTransaksi, saldoAkun, type Meta } from './posting';
import { bukaKunci, kunci, penyesuaian, periksaTutup, rekonsiliasi } from './tutup';

const HARI_INI = '2026-12-14';
const meta = (id: string, ubah: Partial<Meta> = {}): Meta =>
  ({ id, tanggal: '2026-10-10', keterangan: 'uji', lampiranId: 'f1', oleh: 'u', hariIni: HARI_INI, ...ubah });
const galat = (kode: string) => (e: unknown) => e instanceof AkuntansiError && e.kode === kode;
const listrik = { jenis: 'beban', akun: 5001, sumber: 1002, nominal: 100_000 } as const;

async function siap() {
  const [db, inv] = [await dbUji(), await invUji()];
  await catatTransaksi(db, { jenis: 'saldo_awal', kas: 1002, nominal: 1_000_000 }, meta('awal', { tanggal: '2026-10-01' }));
  return { db, inv };
}
const cocok = (db: Awaited<ReturnType<typeof dbUji>>, periode: string, saldoNyata: number) =>
  rekonsiliasi(db, { periode, akun: 1002, saldoNyata, oleh: 'u' });

test('rekonsiliasi: selisih menghalangi, transaksi baru menghalangi lagi, lalu kunci menolak jurnal', async () => {
  const { db, inv } = await siap();
  assert.deepEqual(await cocok(db, '2026-10', 900_000), { saldoBuku: 1_000_000, selisih: -100_000 });
  assert.match((await periksaTutup(db, inv, '2026-10', HARI_INI)).join(' '), /Bank Operasional/);
  await cocok(db, '2026-10', 1_000_000);
  assert.deepEqual(await periksaTutup(db, inv, '2026-10', HARI_INI), []);
  await catatTransaksi(db, listrik, meta('a'));
  await assert.rejects(kunci(db, inv, { periode: '2026-10', oleh: 'u', hariIni: HARI_INI }), galat('INVALID'));
  await cocok(db, '2026-10', 900_000);
  await kunci(db, inv, { periode: '2026-10', oleh: 'u', hariIni: HARI_INI });
  await assert.rejects(catatTransaksi(db, listrik, meta('b', { tetapSimpan: true })), galat('TERKUNCI'));
  const { idPembalik } = await batalkanTransaksi(db, 'a', { alasan: 'salah', oleh: 'u', hariIni: HARI_INI });
  assert.equal((await db.execute({ sql: 'SELECT tanggal FROM akt_transaksi WHERE id = ?', args: [idPembalik] })).rows[0].tanggal, HARI_INI);
});

test('urutan: bulan berjalan dan masa depan ditolak, bulan sebelumnya harus terkunci, buka hanya yang terakhir', async () => {
  const { db, inv } = await siap();
  for (const periode of ['2026-12', '2027-01']) {
    assert.match((await periksaTutup(db, inv, periode, HARI_INI)).join(' '), /belum berakhir/);
  }
  await cocok(db, '2026-11', 1_000_000);
  assert.match((await periksaTutup(db, inv, '2026-11', HARI_INI)).join(' '), /2026-10/);
  await cocok(db, '2026-10', 1_000_000);
  await kunci(db, inv, { periode: '2026-10', oleh: 'u', hariIni: HARI_INI });
  await kunci(db, inv, { periode: '2026-11', oleh: 'u', hariIni: HARI_INI });
  await assert.rejects(bukaKunci(db, { periode: '2026-10', alasan: 'x' }), galat('INVALID'));
  await assert.rejects(bukaKunci(db, { periode: '2026-11', alasan: ' ' }), galat('INVALID'));
  await bukaKunci(db, { periode: '2026-11', alasan: 'koreksi' });
  assert.equal((await db.execute('SELECT COUNT(*) AS n FROM akt_periode_tutup')).rows[0].n, 1);
});

test('penghalang: nota belum dilengkapi dan alat tanpa harga', async () => {
  const { db, inv } = await siap();
  await db.execute("INSERT INTO app_config (key, value) VALUES ('inventory_mulai', '2026-10-01')");
  await inv.execute('CREATE TABLE IF NOT EXISTS alat_inventaris (id INTEGER PRIMARY KEY AUTOINCREMENT, nama TEXT NOT NULL, kategori TEXT, kondisi TEXT, jumlah INTEGER, catatan TEXT, updated_at INTEGER)');
  await inv.execute("INSERT INTO alat_inventaris (nama) VALUES ('Tangga')");
  await db.batch([
    "INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, sumber, dibuat_oleh) VALUES ('INV-PO-x', '2026-10-05', 'pembelian', 'x', 'sistem', 'u')",
    "INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES ('INV-PO-x', 5013, 50000, 0), ('INV-PO-x', 2009, 0, 50000)"
  ], 'write');
  const pesan = (await periksaTutup(db, inv, '2026-10', HARI_INI)).join(' ');
  assert.match(pesan, /pembelian belum dilengkapi/i);
  assert.match(pesan, /alat/i);
});

test('penyesuaian: seimbang dan beralasan; akun rincian, timpang, satu baris, nonaktif ditolak', async () => {
  const { db } = await siap();
  const p = (id: string, baris: { akun: number; debit: number; kredit: number }[], alasan = 'selisih bank') =>
    penyesuaian(db, { id, tanggal: '2026-10-31', baris, alasan, lampiranId: 'f1', oleh: 'u', hariIni: HARI_INI });
  const d = (akun: number, n: number) => ({ akun, debit: n, kredit: 0 });
  const k = (akun: number, n: number) => ({ akun, debit: 0, kredit: n });
  await assert.rejects(p('1', [d(1003, 10), k(1002, 10)]), galat('INVALID'));
  await assert.rejects(p('2', [d(5001, 10), k(1002, 9)]), galat('INVALID'));
  await assert.rejects(p('3', [d(5001, 0)]), galat('INVALID'));
  await assert.rejects(p('4', [d(5001, 10), k(1002, 10)], ' '), galat('INVALID'));
  await db.execute('UPDATE akt_akun SET aktif = 0 WHERE kode = 5002');
  await assert.rejects(p('5', [d(5002, 10), k(1002, 10)]), galat('INVALID'));
  await p('6', [d(5001, 10), k(1002, 10)]);
  await p('6', [d(5001, 10), k(1002, 10)]);
  assert.equal(await saldoAkun(db, 5001), 10);
  assert.equal(await saldoAkun(db, 5001, '2026-10-30'), 0);
});

test('bulan kosong di belakang bulan terkunci ikut tertutup', async () => {
  const { db, inv } = await siap();
  await cocok(db, '2026-10', 1_000_000);
  await kunci(db, inv, { periode: '2026-10', oleh: 'u', hariIni: HARI_INI });
  await assert.rejects(catatTransaksi(db, listrik, meta('z', { tanggal: '2026-09-15' })), galat('TERKUNCI'));
});

test('penyesuaian dikirim ulang dengan isi lain ditolak', async () => {
  const { db } = await siap();
  const p = (n: number) => penyesuaian(db, {
    id: 'p1', tanggal: '2026-10-31', alasan: 'selisih', lampiranId: 'f1', oleh: 'u', hariIni: HARI_INI,
    baris: [{ akun: 5001, debit: n, kredit: 0 }, { akun: 1002, debit: 0, kredit: n }]
  });
  await p(10);
  await assert.rejects(p(20), galat('INVALID'));
});
