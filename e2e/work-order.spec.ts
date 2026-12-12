import { test, expect } from '@playwright/test';

const kirim = (role: string, moduleId: string, values: Record<string, unknown>) => ({
  url: `/api/ops/submit/${moduleId}`,
  opsi: { headers: { cookie: `dev_role=${role}` }, data: { requestId: `uji-${moduleId}-${role}-${Date.now()}`, values } }
});
const dasar = { tanggalInput: '2026-01-05', petugas: 'Petugas Uji', deskripsi: 'Uji', prioritas: 'Tinggi', targetDeadline: '2026-01-10' };

test('work order admin masuk ke finance, sales tidak memakainya', async ({ request }) => {
  const wo = kirim('admin', 'wo-admin', { ...dasar, lokasiItem: 'Kuitansi uji', kategori: 'Keuangan', tujuanDivisi: 'Finance', buktiFoto: 'https://drive.google.com/file/d/uji/view' });
  const res = await request.post(wo.url, wo.opsi);
  expect(res.status(), await res.text()).toBe(200);

  const salah = kirim('admin', 'wo-admin', { ...dasar, lokasiItem: 'AC', kategori: 'Kebersihan', tujuanDivisi: 'Cleaning' });
  expect((await request.post(salah.url, salah.opsi)).status()).toBe(400);
  const ops = kirim('operasional', 'wo-admin', { ...dasar, lokasiItem: 'x', kategori: 'Dokumen', tujuanDivisi: 'Admin' });
  expect((await request.post(ops.url, ops.opsi)).status()).toBe(403);

  const beranda = async (role: string) => (await request.get('/ops', { headers: { cookie: `dev_role=${role}` } })).text();
  expect(await beranda('finance')).toContain('Kuitansi uji');
  expect(await beranda('finance')).not.toContain('Logbook Work Order');
  expect(await beranda('operasional')).toContain('Logbook Work Order');
  expect(await beranda('sales')).not.toContain('Job List');
});

test('kartu bisa digeser dan detailnya dibuka', async ({ page, context, request, baseURL }) => {
  test.skip(!process.env.E2E_CHANNEL, 'butuh browser: E2E_CHANNEL=chrome');
  const wo = kirim('operasional', 'wo-inspeksi', {
    ...dasar, lokasiItem: 'Kamar 2 keran', kategori: 'Sanitasi dan Plumbing', tujuanDivisi: 'Maintenance', buktiFoto: 'https://drive.google.com/file/d/uji/view'
  });
  const res = await request.post(wo.url, wo.opsi);
  expect(res.status(), await res.text()).toBe(200);

  await context.addCookies([{ name: 'dev_role', value: 'operasional', url: baseURL! }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ops');
  const kolom = page.locator('.wo-kolom');
  const kartu = kolom.nth(0).locator('.wo-kartu', { hasText: 'Kamar 2 keran' });
  await expect(kartu).toBeVisible();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'e2e/.tmp/beranda-ops.png' });

  const asal = (await kartu.boundingBox())!;
  const tujuan = (await kolom.nth(1).boundingBox())!;
  await page.mouse.move(asal.x + 20, asal.y + 15);
  await page.mouse.down();
  await page.mouse.move(tujuan.x + tujuan.width / 2, tujuan.y + 80, { steps: 12 });
  const tersimpan = page.waitForResponse((r) => r.url().includes('/api/ops/joblist/status'));
  await page.mouse.up();
  expect((await tersimpan).status()).toBe(200);
  await expect(kolom.nth(1).locator('.wo-kartu', { hasText: 'Kamar 2 keran' })).toBeVisible();
  await page.reload();
  await expect(kolom.nth(1).locator('.wo-kartu', { hasText: 'Kamar 2 keran' })).toBeVisible();

  await kolom.nth(1).getByRole('button', { name: /Detail/ }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Petugas Uji');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'e2e/.tmp/detail-wo.png' });
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'e2e/.tmp/beranda-hp.png', fullPage: true });
});
