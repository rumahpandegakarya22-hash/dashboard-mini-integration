import { test, expect, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { hariIniIso } from '../src/lib/format-tanggal';

const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });
const URL_API = '/api/ops/keuangan/transaksi';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const kirim = (request: APIRequestContext, peran: string, input: object, ubah: object = {}) =>
  request.post(URL_API, {
    ...hdr(peran),
    data: { id: randomUUID(), tanggal: hariIniIso(), keterangan: 'uji', lampiranId: 'berkasuji123456', input, ...ubah }
  });
const bukaSebagai = async (page: import('@playwright/test').Page, peran: string) => {
  await page.context().addCookies([{ name: 'dev_role', value: peran, url: 'http://localhost:3100' }]);
  await page.goto('/ops/keuangan');
};

test.describe.configure({ mode: 'serial' });

test('admin ditolak', async ({ request }) => {
  expect((await kirim(request, 'admin', { jenis: 'prive', kas: 1002, nominal: 1 })).status()).toBe(403);
  expect((await request.get(`${URL_API}?dari=2026-01-01&sampai=2026-12-31`, hdr('admin'))).status()).toBe(403);
});

test('saldo awal hanya owner', async ({ request }) => {
  const input = { jenis: 'saldo_awal', kas: 1002, nominal: 10_000_000 };
  expect((await kirim(request, 'finance', input)).status()).toBe(403);
  expect((await kirim(request, 'owner', input)).status()).toBe(200);
});

test('transaksi mirip minta konfirmasi', async ({ request }) => {
  const input = { jenis: 'prive', kas: 1002, nominal: 111 };
  expect((await kirim(request, 'owner', input)).status()).toBe(200);
  const res = await kirim(request, 'owner', input);
  expect(res.status()).toBe(409);
  expect((await res.json()).kode).toBe('MIRIP');
  expect((await kirim(request, 'owner', input, { tetapSimpan: true })).status()).toBe(200);
});

test('catat beban lewat layar', async ({ page }) => {
  await bukaSebagai(page, 'finance');
  await page.getByRole('button', { name: 'Uang keluar' }).click();
  await page.getByLabel('Kejadian').selectOption('beban');
  await page.getByLabel('Jenis beban').selectOption({ label: 'Beban Listrik' });
  await page.getByLabel('Sumber dana').selectOption({ label: 'Bank Operasional' });
  await page.getByLabel(/^Nominal/).fill('500000');
  await expect(page.getByLabel(/^Nominal/)).toHaveValue('500.000');
  await page.getByLabel('Keterangan').fill('Token listrik uji');
  const simpan = page.getByRole('button', { name: 'Simpan', exact: true });
  await expect(simpan).toBeDisabled();
  await page.locator('input[type=file]').setInputFiles({ name: 'nota.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('Beban Listrik Rp500.000. Bank Operasional berkurang Rp500.000.')).toBeVisible();
  await simpan.click();
  await expect(page.getByRole('status').filter({ hasText: 'Tersimpan' })).toBeVisible();
});

test('batalkan dan isi ulang', async ({ page }) => {
  await bukaSebagai(page, 'finance');
  page.on('dialog', (d) => void d.accept('salah nominal'));
  const lama = page.getByRole('row').filter({ hasText: 'Token listrik uji' }).filter({ hasText: 'Rp500.000' }).filter({ hasNotText: 'Pembatalan:' });
  await lama.getByRole('button', { name: 'Batalkan dan isi ulang' }).click();
  await expect(lama).toContainText('Dibatalkan');
  await expect(page.getByLabel(/^Nominal/)).toHaveValue('500.000');
  await expect(page.getByLabel('Keterangan')).toHaveValue('Token listrik uji');
  await page.getByLabel(/^Nominal/).fill('400000');
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tersimpan' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Rp400.000' })).toBeVisible();
});

test('lebar ponsel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bukaSebagai(page, 'finance');
  await page.getByRole('button', { name: 'Uang keluar' }).click();
  await page.getByLabel('Kejadian').selectOption('beban');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const hasil = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(hasil.violations.filter((v) => v.impact === 'critical')).toEqual([]);
});
