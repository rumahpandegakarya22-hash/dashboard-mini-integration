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

test('penghuni yang sudah check-in: ada di daftar, isi tanggal lahir di form lalu unduh', async ({ page }) => {
  const db = createClient({ url: `file:${path.join(process.cwd(), 'e2e/.tmp/uji.db')}` });
  await page.context().addCookies([{ name: 'dev_role', value: 'admin', url: 'http://localhost:3100' }]);
  for (const [lebar, tinggi] of [[375, 812], [1366, 800]]) {
    await page.setViewportSize({ width: lebar, height: tinggi });
    await page.goto('/ops/admin/perjanjian');
    await page.getByRole('row', { name: /Penghuni Tagihan.*Check-in/ }).getByRole('button', { name: 'Buat Perjanjian' }).click();
    await page.getByLabel('Tempat lahir').fill('Sleman');
    await page.getByLabel('Tanggal lahir').fill('2000-02-03');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOT_DIR) {
      await page.waitForTimeout(600); // animasi buka modal
      await page.screenshot({ path: `${process.env.SHOT_DIR}/perjanjian-${lebar}.png` });
    }
    await page.getByRole('button', { name: 'Batal' }).click();
  }

  await page.getByRole('row', { name: /Penghuni Tagihan/ }).getByRole('button', { name: 'Buat Perjanjian' }).click();
  const isi: Record<string, string> = {
    'Tempat lahir': 'Sleman', 'Tanggal lahir': '2000-02-03', 'No. telepon': '0812', Pekerjaan: 'Mahasiswi', 'Instansi/kampus': 'Kampus Uji',
    'Tanggal mulai': '2027-01-05', 'Durasi (bulan)': '3', 'Harga per bulan (Rp)': '1500000', 'DP (Rp)': '750000',
    'NIK penghuni': '1111222233334444', 'Alamat sesuai KTP': 'Alamat Uji', 'NIK pengelola': '5555666677778888'
  };
  for (const [label, nilai] of Object.entries(isi)) await page.getByLabel(label, { exact: true }).fill(nilai);
  await page.getByLabel('Tipe kamar', { exact: true }).selectOption({ index: 1 });
  const unduhan = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh PDF' }).click();
  expect((await unduhan).suggestedFilename()).toContain('ADM-PSK-TD-');

  const r = (await db.execute("SELECT tempat_lahir, tanggal_lahir FROM booking WHERE no_booking = 'UJI-99'")).rows[0];
  expect({ ...r }).toEqual({ tempat_lahir: 'Sleman', tanggal_lahir: '2000-02-03' });
  // Tes di bawah mengandaikan booking ini belum punya data lahir sendiri.
  await db.execute("UPDATE booking SET tanggal_lahir = NULL, tempat_lahir = NULL WHERE no_booking = 'UJI-99'");
  db.close();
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
