import { test, expect } from '@playwright/test';
import path from 'node:path';
import { createClient } from '@libsql/client';

const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });
const URL_API = '/api/ops/admin/perjanjian';

test('akses ditolak untuk selain owner/admin', async ({ request }) => {
  expect((await request.get(URL_API, hdr('finance'))).status()).toBe(403);
  expect((await request.post(URL_API, { ...hdr('finance'), data: {} })).status()).toBe(403);
});

test('booking tanpa tanggal lahir ditolak, daftar bisa dibaca', async ({ request }) => {
  expect((await request.get(URL_API, hdr('admin'))).status()).toBe(200);
  const detail = await (await request.get(`${URL_API}?booking=UJI-99`, hdr('admin'))).json();
  expect(Array.isArray(detail.tipeKamar)).toBe(true);
  const res = await request.post(URL_API, { ...hdr('admin'), data: { noBooking: 'UJI-99' } });
  expect(res.status()).toBe(400);
  expect((await res.json()).error).toContain('Tanggal lahir');
});

test('PDF terunduh, nomor tetap, data sensitif tidak tersimpan', async ({ request }) => {
  const db = createClient({ url: `file:${path.join(process.cwd(), 'e2e/.tmp/uji.db')}` });
  await db.execute("UPDATE booking SET tanggal_lahir = '2015-01-01', tempat_lahir = 'Sleman' WHERE no_booking = 'UJI-99'");
  const data = {
    noBooking: 'UJI-99', nama: 'Penghuni Uji', nik: '1111222233334444', alamat: 'Alamat Rahasia 1', telp: '0812', pekerjaan: 'Mahasiswi', instansi: 'Kampus Uji',
    kamar: '99', tipe: 'Eco (Non AC)', mulai: '2027-01-05', durasi: '3', harga: '1500000', dp: '750000', nikPengelola: '5555666677778888',
    waliNama: 'Wali Uji', waliNik: '9999000011112222', waliAlamat: 'Alamat Wali Rahasia', waliTelp: '0813'
  };
  const nama: string[] = [];
  for (let i = 0; i < 2; i++) {
    const res = await request.post(URL_API, { ...hdr('admin'), data });
    expect(res.status(), await res.text().catch(() => '')).toBe(200);
    expect((await res.body()).subarray(0, 4).toString()).toBe('%PDF');
    nama.push(res.headers()['content-disposition']);
  }
  expect(nama[0]).toBe(nama[1]);
  expect(nama[0]).toContain('ADM-PSK-TD-001-');

  const isi = JSON.stringify([
    (await db.execute('SELECT * FROM audit_log')).rows,
    (await db.execute('SELECT * FROM app_config')).rows,
    (await db.execute('SELECT * FROM booking')).rows
  ]);
  for (const rahasia of [data.nik, data.alamat, data.waliNik, data.waliAlamat, data.nikPengelola]) expect(isi).not.toContain(rahasia);
  db.close();
});
