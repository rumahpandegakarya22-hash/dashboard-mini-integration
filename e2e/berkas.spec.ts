import { test, expect } from '@playwright/test';

const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const sebagai = (role: string) => ({ cookie: `dev_role=${role}` });

test('unggah masuk penyimpanan R2 (folder uji) dan hak buka mengikuti jenis', async ({ request }) => {
  const unggah = await request.post('/api/ops/upload', {
    headers: sebagai('admin'),
    multipart: { kind: 'penghuni', file: { name: 'ktp.jpg', mimeType: 'image/jpeg', buffer: jpg } }
  });
  expect(unggah.status(), await unggah.text()).toBe(200);
  const { url } = await unggah.json();
  expect(url).toMatch(/^\/api\/ops\/berkas\/r2_penghuni_[0-9a-f]{32}$/);

  const buka = await request.get(url, { headers: sebagai('finance') });
  expect(buka.status()).toBe(200);
  expect(buka.headers()['content-type']).toBe('image/jpeg');
  expect(await buka.body()).toEqual(jpg);
  expect((await request.get(url, { headers: sebagai('operasional') })).status()).toBe(403);
  expect((await request.get(url.replace(/.$/, url.endsWith('0') ? '1' : '0'), { headers: sebagai('owner') })).status()).toBe(404);

  // Tautan R2 diterima saat disimpan bersama form.
  const wo = await request.post('/api/ops/submit/wo-admin', {
    headers: sebagai('admin'),
    data: { requestId: `uji-berkas-${Date.now()}`, values: { tanggalInput: '2026-01-05', petugas: 'Uji', lokasiItem: 'KTP uji', kategori: 'Dokumen', deskripsi: 'Uji', prioritas: 'Rendah', tujuanDivisi: 'Admin', targetDeadline: '2026-01-10', buktiFoto: url } }
  });
  expect(wo.status(), await wo.text()).toBe(200);
});
