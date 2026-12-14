import { test, expect } from '@playwright/test';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { dalamTransaksi } from '../src/lib/akuntansi/posting';
import { terbitTagihan } from '../src/lib/akuntansi/tagihan';

const db = () => createClient({ url: `file:${path.join(process.cwd(), 'e2e/.tmp/uji.db').split(path.sep).join('/')}` });
const h = { cookie: 'dev_role=owner' };
const baru = (process.env.E2E_BUKU_BARU ?? '1') === '1';
const bukti = { kas: 1002, tanggal: '2026-01-02', lampiranId: 'bukti-0000000001' };
const items = Object.fromEntries(Array.from({ length: 26 }, (_, i) => [`item${String(i + 1).padStart(2, '0')}`, 'Baik']));
const item_fotos = Array.from({ length: 26 }, (_, i) => ({ item_no: i + 1, url: 'https://drive.google.com/file/d/uji/view' }));

test('approval inspeksi menjalankan check-in lalu checkout otomatis', async ({ request }) => {
  const d = db();
  const satu = async (sql: string) => (await d.execute(sql)).rows[0];
  // Trigger check-in mencari kamar dengan id 'KTD-<nomor>'.
  await d.execute("INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan, status) VALUES ('KTD-9', 9, 'Standar', 1500000, 'Kosong')");
  await d.execute(`INSERT INTO booking (no_booking, tanggal_booking, nama_penyewa, no_hp, kamar_no, tgl_masuk, durasi_bulan, status_booking)
                   VALUES ('BK-UJI', '2026-01-01', 'Penghuni Uji', '081234567890', 9, '2026-01-02', 1, 'Konfirmasi')`);
  const kas = Number((await satu(`SELECT kode FROM coa WHERE grup_laporan = 'Kas & Bank' LIMIT 1`)).kode);
  const terima = baru
    ? await request.post('/api/ops/keuangan/tagihan', { headers: h, data: { aksi: 'deposit_terima', noBooking: 'BK-UJI', nominal: 2000000, ...bukti } })
    : await request.post('/api/ops/admin/deposit', { headers: h, data: { aksi: 'terima', noBooking: 'BK-UJI', nominal: 2000000, akunKas: kas } });
  expect(terima.status(), await terima.text()).toBe(200);

  const awal = { id_penghuni: 'BK-UJI', no_kamar: 9, nama_penghuni: 'Penghuni Uji', items, catatan_awal: '', tanggal_cek_awal: '2026-01-02', pic: 'uji', fotos: [item_fotos[0].url] };
  const tanpaFoto = await request.post('/api/ops/admin/pre-checkin', { headers: h, data: awal });
  expect(tanpaFoto.status()).toBe(400);

  const pre = await request.post('/api/ops/admin/pre-checkin', { headers: h, data: { ...awal, item_fotos } });
  expect(pre.status(), await pre.text()).toBe(200);
  const acc = await request.post('/api/ops/admin/approval-kondisi', { headers: h, data: { id: (await pre.json()).id, fase: 'awal', action: 'setujui' } });
  expect(await acc.text()).toContain('sudah Check-in');
  expect((await satu(`SELECT status_booking FROM booking WHERE no_booking = 'BK-UJI'`)).status_booking).toBe('Check-in');
  const id = String((await satu(`SELECT id_penghuni FROM booking WHERE no_booking = 'BK-UJI'`)).id_penghuni);
  expect((await satu(`SELECT COUNT(*) AS n FROM active_tenant WHERE id_penghuni = '${id}'`)).n).toBe(1);

  // Lunas s.d. 2 Jan, checkout 1 Feb = 30 hari lewat; ditambah denda belum dibayar.
  await d.execute('PRAGMA foreign_keys = OFF');
  const inv = await d.execute(`INSERT INTO invoice_sewa (no_inv, id_penghuni, nama, no_kamar, harga_sewa, periode_awal, periode_akhir, tanggal_pembayaran)
                               VALUES ('INV-UJI', '${id}', 'Penghuni Uji', '9', 1500000, '2025-12-02', '2026-01-02', '2025-12-02')`);
  await d.execute(`INSERT INTO payment (id_payment, id_penghuni, invoice_sewa_id, amount, periode_awal, periode_akhir, status)
                   VALUES ('PAY-UJI', '${id}', ${Number(inv.lastInsertRowid)}, 1500000, '2025-12-02', '2026-01-02', 'Paid')`);
  await d.execute(`INSERT INTO sanksi_penghuni (id_penghuni, pelanggaran_id, jenis, nama, denda) VALUES ('${id}', 1, 'satuan', 'Denda uji', 50000)`);
  if (baru) {
    const sanksiId = Number((await satu(`SELECT id FROM sanksi_penghuni WHERE id_penghuni = '${id}'`)).id);
    await dalamTransaksi(d, (tx) => terbitTagihan(tx, { nomor: `DND-${sanksiId}`, idPenghuni: id, noKamar: '9', jenis: 'denda', sewa: 0, denda: 50000, tanggal: '2026-01-15', oleh: 'uji' }));
  }
  const keluar = await request.post('/api/ops/admin/pre-checkout', {
    headers: h,
    data: { kk_id: (await satu(`SELECT id FROM kondisi_kamar WHERE id_penghuni = '${id}'`)).id, id_penghuni: id, items, catatan_akhir: '', tanggal_cek_akhir: '2026-02-01', pic: 'uji', item_fotos }
  });
  expect(keluar.status(), await keluar.text()).toBe(200);
  const accKeluar = await request.post('/api/ops/admin/approval-kondisi', { headers: h, data: { id: (await keluar.json()).id, fase: 'akhir', action: 'setujui' } });
  expect(await accKeluar.text()).toContain('sudah Checkout');
  const log = await satu(`SELECT ada_tunggakan, nominal_tunggakan, pengembalian_deposit FROM checkout_log WHERE id_penghuni = '${id}'`);
  expect([log.ada_tunggakan, log.nominal_tunggakan, log.pengembalian_deposit]).toEqual(['Tidak', 0, 450000]);

  // Akun 2104: masuk 2.000.000, keluar lewat potongan lalu pengembalian → saldo nol.
  // Titipan deposit yang belum keluar: akun 2005 (buku baru) atau 2104 (buku lama).
  const saldo = async () => Number((await satu(baru
    ? 'SELECT COALESCE(SUM(kredit - debit), 0) AS n FROM akt_jurnal WHERE akun_kode = 2005'
    : `SELECT COALESCE(SUM(CASE WHEN akun_kredit_kode = 2104 THEN nominal WHEN akun_debit_kode = 2104 THEN -nominal END), 0) AS n FROM jurnal_transaksi`)).n);
  expect(await saldo()).toBe(450000);
  expect((await satu(`SELECT status, dibayar_pada IS NOT NULL AS lunas FROM sanksi_penghuni WHERE id_penghuni = '${id}'`))).toMatchObject({ status: 'selesai', lunas: 1 });
  const kk = (await satu(`SELECT id FROM kondisi_kamar WHERE id_penghuni = '${id}'`)).id;
  const keluarkan = () => baru
    ? request.post('/api/ops/keuangan/tagihan', { headers: h, data: { aksi: 'deposit_kembali', kkId: Number(kk), ...bukti, tanggal: '2026-02-01' } })
    : request.post('/api/ops/admin/deposit', { headers: h, data: { aksi: 'kembalikan', id: Number(kk), akunKas: kas } });
  const kembali = await keluarkan();
  expect(kembali.status(), await kembali.text()).toBe(200);
  expect(await saldo()).toBe(0);
  expect((await keluarkan()).status()).toBe(baru ? 400 : 409);
  expect((await satu(`SELECT status_booking FROM booking WHERE no_booking = 'BK-UJI'`)).status_booking).toBe('Check-out');
  expect((await satu(`SELECT COUNT(*) AS n FROM active_tenant WHERE id_penghuni = '${id}'`)).n).toBe(0);
  d.close();
});
