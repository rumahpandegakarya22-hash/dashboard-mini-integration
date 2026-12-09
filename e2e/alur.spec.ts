import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('waiting list: submit lewat API tersimpan dan idempoten', async ({ request }) => {
  const h = { cookie: 'dev_role=owner' };
  const body = { requestId: `e2e-${Date.now()}`, values: { nama: 'Calon Uji', nomor_whatsapp: '081234567890', status: 'Menunggu' } };
  const a = await request.post('/api/ops/submit/tambah-waiting-list', { headers: h, data: body });
  expect(a.status(), await a.text()).toBe(200);
  const b = await request.post('/api/ops/submit/tambah-waiting-list', { headers: h, data: body });
  expect(b.status()).toBe(409);
  const c = await request.post('/api/ops/submit/tambah-waiting-list', { headers: h, data: { requestId: `e2e-x-${Date.now()}`, values: { nomor_whatsapp: '0812' } } });
  expect(c.status()).toBe(400);
});

for (const [nama, lebar, tinggi] of [['mobile', 390, 844], ['desktop', 1366, 800]] as const) {
  test.describe(nama, () => {
    test.use({ viewport: { width: lebar, height: tinggi }, extraHTTPHeaders: { cookie: 'dev_role=owner' } });
    for (const p of ['/ops', '/dashboard', '/inventory']) {
      test(`${p}: tanpa scroll horizontal dan tanpa pelanggaran aksesibilitas kritis`, async ({ page, context }) => {
        await context.addCookies([{ name: 'dev_role', value: 'owner', url: 'http://localhost:3100' }]);
        await page.goto(p, { waitUntil: 'load' });
        const lebarOk = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
        expect(lebarOk).toBe(true);
        const hasil = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        const kritis = hasil.violations.filter((v) => v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length})`);
        expect(kritis).toEqual([]);
      });
    }
  });
}
