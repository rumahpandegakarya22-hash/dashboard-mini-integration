import { test, expect, type Page } from '@playwright/test';

const masuk = (page: Page, peran: string) => page.context().addCookies([{ name: 'dev_role', value: peran, url: 'http://localhost:3100' }]);
const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });

test.describe('Evaluasi', () => {
  test('owner: pertumbuhan "belum cukup", elastisitas menampilkan kemajuan dan peristiwa bisa ditambah', async ({ page, request }) => {
    await masuk(page, 'owner');
    await page.goto('/bi/evaluasi');
    await expect(page.getByText(/Belum cukup data untuk pertumbuhan tahunan/)).toBeVisible();
    await page.getByRole('tab', { name: 'Elastisitas' }).click();
    await expect(page.getByText(/Belum cukup data untuk elastisitas/)).toBeVisible();
    await expect(page.getByText(/dari 3 perubahan harga/)).toBeVisible();

    const catatan = `Cat ulang ${Date.now()}`;
    await page.getByLabel('Tanggal').fill('2026-10-01');
    await page.getByLabel('Catatan').fill(catatan);
    await page.getByRole('button', { name: 'Tambah peristiwa' }).click();
    await expect(page.getByText('Peristiwa tercatat.')).toBeVisible();

    const res = await request.get('/api/bi/peristiwa?lokasi=A', hdr('owner'));
    expect(res.status()).toBe(200);
    expect((await res.json()).peristiwa.some((p: { catatan: string }) => p.catatan === catatan)).toBe(true);
  });

  test('Properti B menampilkan keterangan rencana tanpa angka', async ({ page, request }) => {
    await masuk(page, 'owner');
    await page.goto('/bi/evaluasi?lokasi=B');
    await expect(page.getByText(/masih rencana/)).toBeVisible();
    const res = await request.post('/api/bi/peristiwa', { ...hdr('owner'), data: { lokasi: 'B', tanggal: '2026-10-01', jenis: 'renovasi', catatan: 'x' } });
    expect(res.status()).toBe(400);
  });

  test('admin dialihkan dari /bi/evaluasi dan API peristiwa ditolak', async ({ page, request }) => {
    await masuk(page, 'admin');
    await page.goto('/bi/evaluasi');
    await expect(page).toHaveURL(/\/dashboard/);
    expect([401, 403]).toContain((await request.get('/api/bi/peristiwa?lokasi=A', hdr('admin'))).status());
  });
});
