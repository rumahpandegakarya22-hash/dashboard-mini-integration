import { test, expect } from '@playwright/test';
import path from 'node:path';
import { createClient } from '@libsql/client';

const db = () => createClient({ url: `file:${path.join(process.cwd(), 'e2e/.tmp/uji.db').split(path.sep).join('/')}` });
const h = { cookie: 'dev_role=owner' };
const items = Object.fromEntries(Array.from({ length: 26 }, (_, i) => [`item${String(i + 1).padStart(2, '0')}`, 'Baik']));
const item_fotos = Array.from({ length: 26 }, (_, i) => ({ item_no: i + 1, url: 'https://drive.google.com/file/d/uji/view' }));

test('approval inspeksi menjalankan check-in lalu checkout otomatis', async ({ request }) => {
  const d = db();
  const satu = async (sql: string) => (await d.execute(sql)).rows[0];
  // Trigger check-in mencari kamar dengan id 'KTD-<nomor>'.
  await d.execute("INSERT INTO kamar (id_kamar, no_kamar, tipe_kamar, harga_bulan, status) VALUES ('KTD-9', 9, 'Standar', 1500000, 'Kosong')");
  await d.execute(`INSERT INTO booking (no_booking, tanggal_booking, nama_penyewa, no_hp, kamar_no, tgl_masuk, durasi_bulan, status_booking)
                   VALUES ('BK-UJI', '2026-01-01', 'Penghuni Uji', '081234567890', 9, '2026-01-02', 1, 'Konfirmasi')`);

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

  await d.execute('PRAGMA ignore_check_constraints = ON'); // cukup baris payment, tanpa invoice
  await d.execute(`INSERT INTO payment (id_penghuni, amount, periode_akhir, status) VALUES ('${id}', 1500000, '2099-01-01', 'Paid')`);
  const keluar = await request.post('/api/ops/admin/pre-checkout', {
    headers: h,
    data: { kk_id: (await satu(`SELECT id FROM kondisi_kamar WHERE id_penghuni = '${id}'`)).id, id_penghuni: id, items, catatan_akhir: '', tanggal_cek_akhir: '2026-02-01', pic: 'uji', item_fotos }
  });
  expect(keluar.status(), await keluar.text()).toBe(200);
  const accKeluar = await request.post('/api/ops/admin/approval-kondisi', { headers: h, data: { id: (await keluar.json()).id, fase: 'akhir', action: 'setujui' } });
  expect(await accKeluar.text()).toContain('sudah Checkout');
  expect((await satu(`SELECT status_booking FROM booking WHERE no_booking = 'BK-UJI'`)).status_booking).toBe('Check-out');
  expect((await satu(`SELECT COUNT(*) AS n FROM active_tenant WHERE id_penghuni = '${id}'`)).n).toBe(0);
  d.close();
});
