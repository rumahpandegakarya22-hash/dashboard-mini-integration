import test from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { siapLama, lama } from './salin.test';
import { salinRiwayat } from './salin';
import { salinTagihan } from './salin-tagihan';
import { catatTransaksi } from './posting';
import { kunciBulanLama, periksaTarget, selisihPenghuni } from './latihan';

const PROD = 'libsql://ktd-prod-abc.turso.io';

test('target latihan: berkas lokal boleh; jarak jauh hanya dengan flag dan bukan produksi', () => {
  assert.equal(periksaTarget({ url: 'file:/tmp/x.db', remote: false, produksi: PROD }), null);
  assert.match(periksaTarget({ url: 'libsql://lain.turso.io', remote: false, produksi: PROD })!, /file:/);
  assert.match(periksaTarget({ url: PROD, remote: true, produksi: PROD })!, /produksi/i);
  assert.match(periksaTarget({ url: 'libsql://ktd-prod-abc.turso.io?x=1', remote: true, produksi: PROD })!, /produksi/i);
  assert.match(periksaTarget({ url: 'file:/tmp/x.db', remote: true, produksi: PROD })!, /jarak jauh/i);
  assert.equal(periksaTarget({ url: 'libsql://ktd-latihan-abc.turso.io', remote: true, produksi: PROD }), null);
});

async function salinan(): Promise<Client> {
  const db = await siapLama();
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('P1', 'Budi Santoso', '5', '2026-01-01')");
  await db.execute(`INSERT INTO invoice_sewa (no_inv, id_penghuni, nama, tanggal_pembayaran, periode_awal, periode_akhir, no_kamar, jumlah_bulan, harga_sewa, total_sewa, total_listrik, diskon, pajak, grand_total)
    VALUES ('INV/1', 'P1', 'Budi Santoso', '2026-04-02', '2026-04-01', '2026-05-31', '5', 2, 500000, 1000000, 0, 0, 0, 1000000)`);
  await lama(db, 1103, 2105, 1_000_000, 'Terima sewa 2 bln dimuka Budi Santoso KTD 5', '2026-04-02');
  await lama(db, 5101, 1103, 400_000, 'listrik', '2026-05-03');
  await salinRiwayat(db);
  await salinTagihan(db, { dpTerpakai: [], tanggal: '2026-12-15' });
  return db;
}

test('total dibayar per penghuni sama; selisih terlihat bila salah satu sisi berubah', async () => {
  const db = await salinan();
  assert.deepEqual(await selisihPenghuni(db), []);
  await db.execute("UPDATE invoice_sewa SET grand_total = 900000 WHERE no_inv = 'INV/1'");
  assert.deepEqual(await selisihPenghuni(db), [{ idPenghuni: 'P1', lama: 900_000, baru: 1_000_000 }]);
});

test('kunci semua bulan lama: berurutan, hanya bila tanpa selisih, tidak sampai bulan berjalan', async () => {
  const db = await salinan();
  await assert.rejects(kunciBulanLama(db, { sampai: '2026-12', oleh: 'owner', hariIni: '2026-12-15' }), /bulan berjalan/i);
  await db.execute("UPDATE jurnal_transaksi SET nominal = 399000 WHERE keterangan = 'listrik'");
  await assert.rejects(kunciBulanLama(db, { sampai: '2026-05', oleh: 'owner', hariIni: '2026-12-15' }), /selisih/i);
  await db.execute("UPDATE jurnal_transaksi SET nominal = 400000 WHERE keterangan = 'listrik'");
  assert.deepEqual(await kunciBulanLama(db, { sampai: '2026-05', oleh: 'owner', hariIni: '2026-12-15' }), { terkunci: ['2026-04', '2026-05'] });
  assert.deepEqual(await kunciBulanLama(db, { sampai: '2026-05', oleh: 'owner', hariIni: '2026-12-15' }), { terkunci: [] });
  await assert.rejects(
    catatTransaksi(db, { jenis: 'prive', kas: 1002, nominal: 1 }, { id: 'x', tanggal: '2026-05-10', keterangan: 'u', lampiranId: 'f', oleh: 'u', hariIni: '2026-12-15' }),
    /kunci/i
  );
});
