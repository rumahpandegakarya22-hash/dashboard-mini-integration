import { test, expect, type Page } from '@playwright/test';

const masuk = (page: Page, peran: string) => page.context().addCookies([{ name: 'dev_role', value: peran, url: 'http://localhost:3100' }]);
const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });

test.describe('Business Analytics', () => {
  test('owner: Properti B berstatus rencana tanpa angka', async ({ page }) => {
    await masuk(page, 'owner');
    await page.goto('/bi');
    await expect(page.getByRole('heading', { name: 'Business Analytics' })).toBeVisible();
    await page.goto('/bi?lokasi=B');
    await expect(page.getByText(/berstatus rencana/)).toBeVisible();
    await expect(page.locator('.stat-card')).toHaveCount(0);
  });

  test('owner: Segarkan data selesai dan menampilkan waktu pembaruan', async ({ page }) => {
    await masuk(page, 'owner');
    await page.goto('/bi');
    await page.getByRole('button', { name: 'Segarkan data' }).click();
    await expect(page.getByText('Selesai.')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/Terakhir diperbarui \d{4}-\d{2}-\d{2}/)).toBeVisible();
  });

  test('owner: kalkulator terbuka di /bi/kalkulator, skenario dibuat dan tersimpan di database BI', async ({ page, request }) => {
    await masuk(page, 'owner');
    await page.goto('/bi/kalkulator');
    const nama = `Skenario E2E ${Date.now()}`;
    await page.getByLabel('Nama', { exact: true }).fill(nama);
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByText('Skenario tersimpan.')).toBeVisible();
    const daftar = await request.get('/api/bi/kalkulator', hdr('owner'));
    expect(daftar.status()).toBe(200);
    expect((await daftar.json()).skenario.map((x: { nama: string }) => x.nama)).toContain(nama);
  });

  test('tautan lama /dashboard/kalkulator dialihkan ke /bi/kalkulator, Analitik tetap di Dashboard', async ({ request }) => {
    const lama = await request.get('/dashboard/kalkulator', { ...hdr('owner'), maxRedirects: 0 });
    expect([307, 308]).toContain(lama.status());
    expect(lama.headers().location).toMatch(/\/bi\/kalkulator$/);
    const analitik = await request.get('/dashboard/analitik', hdr('owner'));
    expect(analitik.status()).toBe(200);
  });

  test('admin: /bi dialihkan ke /dashboard dan API segarkan ditolak', async ({ page, request }) => {
    await masuk(page, 'admin');
    await page.goto('/bi');
    await expect(page).toHaveURL(/\/dashboard/);
    const res = await request.post('/api/bi/segarkan', { ...hdr('admin'), data: {} });
    expect([401, 403]).toContain(res.status());
  });
});
