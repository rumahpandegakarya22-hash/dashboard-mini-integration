import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { bacaAturan, simpanParameter } from '../poin/db';
import { jalankanMigrasi } from '../poin/db-uji';
import { batalkanCatatan, beritahu, catat, sinkron } from '../poin/layanan';
import { hitungTunggakanBaru } from '../tunggakan';
import { bacaTagihan } from '../pengingat/db';
import { dalamTransaksi, saldoAkun } from './posting';
import { saldoTagihan, terbitTagihan, terimaPembayaran } from './tagihan';
import { potongCheckout } from './titipan';
import { bayarDariBukti } from './bukti';
import { siapTagihan, sewa } from './tagihan.test';

process.env.BUKU_BARU = '1';

const LAMPIRAN = 'bukti-0000000001';
const bayar = (db: Client, tagihanId: number, nominal: number, id: string) =>
  terimaPembayaran(db, { id, tagihanId, kas: 1002, nominal, tanggal: '2026-12-02', lampiranId: LAMPIRAN, oleh: 'u', hariIni: '2027-02-01' });

async function sewaSatuBulan(db: Client): Promise<number> {
  const inv = await db.execute(`INSERT INTO invoice_sewa (no_inv, id_penghuni, nama, no_kamar, harga_sewa, periode_awal, periode_akhir, jumlah_bulan)
    VALUES ('INV-1', 'P1', 'Uji', 'A1', 1500000, '2026-12-01', '2027-01-01', 1) RETURNING id`);
  return dalamTransaksi(db, (tx) => terbitTagihan(tx, sewa({
    jumlahBulan: 1, sewa: 1_500_000, listrik: 0, diskon: 0, invoiceSewaId: Number(inv.rows[0].id)
  })));
}

async function denda(db: Client) {
  for (const f of ['040_poin_pelanggaran', '041_poin_tindak_lanjut']) await jalankanMigrasi(db, `db/schema/${f}.sql`);
  const { parameter } = await bacaAturan(db);
  await simpanParameter({ ...parameter, berlakuSejak: '2026-01-01' }, 'owner', db);
  const id = await catat({ idPenghuni: 'P1', kode: 'B6', tanggal: '2026-12-01', jam: '', area: 'Dapur', deskripsi: 'uji', tindakan: '', buktiUrl: '', saksi: 'Dewi', jumlahSatuan: 0 },
    'admin', { db, kini: '2026-12-01 09:00' });
  await beritahu(id, { db, kini: '2026-12-01 10:00' });
  await sinkron({ db, kini: '2026-12-20 09:00' });
  return id;
}

test('sanksi denda membuat tagihan; void catatan membatalkannya', async () => {
  const db = await siapTagihan();
  const id = await denda(db);
  const [t] = await saldoTagihan(db, { idPenghuni: 'P1', terbuka: true });
  assert.match(t.nomor, /^DND-\d+$/);
  assert.equal(await saldoAkun(db, 4005), t.total);
  await batalkanCatatan(id, 'salah orang', 'owner', { db, kini: '2026-12-21 09:00' });
  assert.equal((await saldoTagihan(db, { idPenghuni: 'P1', terbuka: true })).length, 0);
  assert.equal(await saldoAkun(db, 1003), 0);
});

test('denda yang sudah dibayar tidak bisa di-void', async () => {
  const db = await siapTagihan();
  const id = await denda(db);
  const [t] = await saldoTagihan(db, { idPenghuni: 'P1', terbuka: true });
  await bayar(db, t.id, 10_000, 'B1');
  await assert.rejects(batalkanCatatan(id, 'salah orang', 'owner', { db, kini: '2026-12-21 09:00' }), /dibayar/i);
});

test('tunggakan = sisa tagihan + prorata, tanpa menghitung dua kali sesudah check-out', async () => {
  const db = await siapTagihan();
  const tagihan = await sewaSatuBulan(db);
  await bayar(db, tagihan, 500_000, 'B1');
  const t = await hitungTunggakanBaru(db, 'P1', '2027-01-16');
  assert.deepEqual([t.sewa, t.prorata, t.denda, t.total, t.lunasSampai], [1_750_000, 750_000, 0, 1_750_000, '2027-01-01']);

  await dalamTransaksi(db, (tx) => potongCheckout(tx, { kkId: 7, idPenghuni: 'P1', tanggal: '2027-01-16', oleh: 'u', prorata: t.prorata!, potong: 1_200_000, kerusakan: 0 }));
  const sesudah = await hitungTunggakanBaru(db, 'P1', '2027-01-16');
  assert.deepEqual([sesudah.sewa, sesudah.prorata], [550_000, 0]);
  assert.equal(await saldoAkun(db, 1003), 550_000);
});

test('pengingat menyebut sisa periode yang dicicil', async () => {
  const db = await siapTagihan();
  await db.execute("INSERT INTO active_tenant (id_penghuni, nama_lengkap, no_kamar) VALUES ('P1', 'Uji', 'A1')");
  await db.execute(`INSERT INTO invoice_sewa (no_inv, id_penghuni, nama, no_kamar, periode_awal, periode_akhir, jumlah_bulan, tanggal_pembayaran)
    VALUES ('INV-0', 'P1', 'Uji', 'A1', '2026-11-01', '2026-12-01', 1, '2026-11-01')`);
  const tagihan = await sewaSatuBulan(db);
  assert.equal((await bacaTagihan(db))[0].sisa, undefined);
  await bayar(db, tagihan, 500_000, 'B1');
  assert.equal((await bacaTagihan(db))[0].sisa, 1_000_000);
});

test('bukti bayar penghuni melunasi tagihan invoice-nya, sekali saja', async () => {
  const db = await siapTagihan();
  const tagihan = await sewaSatuBulan(db);
  const invoice = Number((await db.execute("SELECT id FROM invoice_sewa WHERE no_inv = 'INV-1'")).rows[0].id);
  await db.execute({
    sql: "INSERT INTO tr_payment_proof (id, id_penghuni, invoice_sewa_id, file_url, file_type, file_size, created_at) VALUES ('BK1', 'P1', ?, '/api/ops/berkas/x', 'image/png', 1, '2026-12-03 01:00:00')",
    args: [invoice]
  });
  const p = { idBukti: 'BK1', akun: '', oleh: 'u', hariIni: '2027-02-01' };
  await assert.rejects(bayarDariBukti(db, p), /kas atau bank/i);
  const akun = String((await db.execute('SELECT nama FROM akt_akun WHERE kode = 1002')).rows[0].nama);
  await assert.rejects(bayarDariBukti(db, { ...p, akun, nominal: 2_000_000 }), /melebihi/i);
  const r = await bayarDariBukti(db, { ...p, akun });
  assert.equal(r.noInv, 'INV-1');
  assert.equal((await saldoTagihan(db)).find((t) => t.id === tagihan)!.sisa, 0);
  assert.equal((await db.execute("SELECT tanggal FROM akt_transaksi WHERE id = 'BUKTI-BK1'")).rows[0].tanggal, '2026-12-03');
  assert.match((await bayarDariBukti(db, { ...p, akun })).pesan, /sudah/i);
  assert.equal(await saldoAkun(db, 1002), 1_500_000);
});
