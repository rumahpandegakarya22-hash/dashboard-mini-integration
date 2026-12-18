import { test, expect, type Page } from '@playwright/test';

const masuk = (page: Page, peran: string) => page.context().addCookies([{ name: 'dev_role', value: peran, url: 'http://localhost:3100' }]);
const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });

test.describe('Studi Kelayakan', () => {
  test('template Kosong menampilkan ajakan mengisi data', async ({ page }) => {
    await masuk(page, 'owner');
    const galat: string[] = [];
    page.on('pageerror', (e) => galat.push(e.message));
    await page.goto('/bi/kelayakan');
    await page.getByRole('button', { name: 'Template: Kosong' }).click();
    await expect(page.getByText('Isi data untuk melihat hasil.')).toBeVisible();
    expect(galat.filter((m) => !/Clerk|Hydration/i.test(m))).toEqual([]);
  });

  test('owner membuat skenario dari template Reposisi, melihat hasil, dan menyimpan', async ({ page, request }) => {
    await masuk(page, 'owner');
    await page.goto('/bi/kelayakan');
    await page.getByRole('button', { name: 'Template: Reposisi kost premium' }).click();
    await page.getByLabel('Nominal (Rp)').first().fill('100000000');
    await page.getByLabel('Per bulan (Rp)').first().fill('10000000');
    await expect(page.getByText('Isi data untuk melihat hasil.')).toHaveCount(0);
    await expect(page.getByText('NPV').first()).toBeVisible();
    await expect(page.getByText('Balik modal').first()).toBeVisible();

    const nama = `Kelayakan E2E ${Date.now()}`;
    await page.locator('section').first().getByRole('textbox').fill(nama);
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByText('Skenario tersimpan.')).toBeVisible();

    const res = await request.get('/api/bi/kelayakan', hdr('owner'));
    expect(res.status()).toBe(200);
    const { skenario } = await res.json();
    const s = skenario.find((x: { nama: string }) => x.nama === nama);
    expect(s?.hasil?.skenario?.dasar?.npv).toEqual(expect.any(Number));
  });

  test('admin ditolak di API kelayakan', async ({ request }) => {
    expect([401, 403]).toContain((await request.get('/api/bi/kelayakan', hdr('admin'))).status());
    expect([401, 403]).toContain((await request.post('/api/bi/kelayakan', { ...hdr('admin'), data: {} })).status());
  });
});
