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

test('sentuh: usapan biasa tidak memindahkan, tahan lalu geser memindahkan', async ({ browser, request, baseURL }) => {
  test.skip(!process.env.E2E_CHANNEL, 'butuh browser: E2E_CHANNEL=chrome');
  const wo = kirim('operasional', 'wo-inspeksi', {
    ...dasar, lokasiItem: 'Uji sentuh', kategori: 'Sanitasi dan Plumbing', tujuanDivisi: 'Maintenance', buktiFoto: 'https://drive.google.com/file/d/uji/view'
  });
  expect((await request.post(wo.url, wo.opsi)).status()).toBe(200);

  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.addCookies([{ name: 'dev_role', value: 'operasional', url: baseURL! }]);
  const page = await context.newPage();
  await page.goto('/ops');
  await page.waitForTimeout(2500);
  const kolom = page.locator('.wo-kolom');
  const kartu = kolom.nth(0).locator('.wo-kartu', { hasText: 'Uji sentuh' });
  // Jauhkan dari tepi bawah, tempat tombol Clerk mode dev menutupi halaman.
  await kartu.evaluate((e) => {
    e.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -200);
  });
  await page.waitForTimeout(500);
  const cdp = await context.newCDPSession(page);
  const sentuh = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  const geser = async (tahanMs: number) => {
    const a = (await kartu.boundingBox())!;
    const b = (await kolom.nth(1).boundingBox())!;
    const [x0, y0, x1] = [a.x + 20, a.y + 15, b.x + b.width / 2];
    await sentuh('touchStart', x0, y0);
    await page.waitForTimeout(tahanMs);
    for (let i = 1; i <= 15; i++) {
      await sentuh('touchMove', x0 + ((x1 - x0) * i) / 15, y0);
      await page.waitForTimeout(16);
    }
    await sentuh('touchEnd');
    await page.waitForTimeout(1200);
  };

  await geser(0);
  await expect(kartu).toBeVisible();
  await geser(600);
  await expect(kolom.nth(1).locator('.wo-kartu', { hasText: 'Uji sentuh' })).toBeVisible();
  await page.screenshot({ path: 'e2e/.tmp/beranda-hp-ops.png' });
  await context.close();
});

test('Owner: papan hanya tugas untuk Owner, logbook hanya prioritas tinggi', async ({ page, context, request, baseURL }) => {
  test.skip(!process.env.E2E_CHANNEL, 'butuh browser: E2E_CHANNEL=chrome');
  const minta = kirim('admin', 'wo-admin', { ...dasar, lokasiItem: 'Minta persetujuan', kategori: 'Keuangan', tujuanDivisi: 'Owner', buktiFoto: 'https://drive.google.com/file/d/uji/view' });
  const res = await request.post(minta.url, minta.opsi);
  expect(res.status(), await res.text()).toBe(200);
  const rendah = kirim('operasional', 'wo-inspeksi', { ...dasar, prioritas: 'Rendah', targetDeadline: '2035-01-10', lokasiItem: 'Hal sepele', kategori: 'Sipil dan Bangunan', tujuanDivisi: 'Maintenance', buktiFoto: 'https://drive.google.com/file/d/uji/view' });
  expect((await request.post(rendah.url, rendah.opsi)).status()).toBe(200);

  const beres = kirim('operasional', 'wo-inspeksi', { ...dasar, lokasiItem: 'Sudah beres', kategori: 'Sipil dan Bangunan', tujuanDivisi: 'Maintenance', buktiFoto: 'https://drive.google.com/file/d/uji/view' });
  expect((await request.post(beres.url, beres.opsi)).status()).toBe(200);
  await context.addCookies([{ name: 'dev_role', value: 'operasional', url: baseURL! }]);
  await page.goto('/ops');
  const label = await page.locator('.wo-kartu', { hasText: 'Sudah beres' }).getByRole('button').getAttribute('aria-label');
  const selesai = await context.request.post('/api/ops/joblist/status', { data: { id: Number(label!.replace(/\D/g, '')), status: 'Complete' } });
  expect(selesai.status()).toBe(200);

  await context.clearCookies(); // cookie Clerk dev dari peran sebelumnya membuat handshake gagal
  await context.addCookies([{ name: 'dev_role', value: 'owner', url: baseURL! }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ops');
  const papan = page.getByRole('region', { name: 'Job List' });
  const logbook = page.getByRole('region', { name: 'Logbook Work Order' });
  await expect(papan).toContainText('Minta persetujuan');
  await expect(papan).not.toContainText('Kamar 2 keran');
  await expect(logbook).toContainText('Kamar 2 keran');
  await expect(logbook).not.toContainText('Hal sepele');
  await expect(logbook).not.toContainText('Sudah beres');
  await expect(logbook).toContainText('Lewat ');
  await page.waitForTimeout(2000);
  await page.locator('.wo-beranda').screenshot({ path: 'e2e/.tmp/beranda-owner.png' });
});

test('Owner menolak pengajuan; pengirim melihat alasannya', async ({ context, page, request, baseURL }) => {
  test.skip(!process.env.E2E_CHANNEL, 'butuh browser: E2E_CHANNEL=chrome');
  const minta = kirim('admin', 'wo-admin', { ...dasar, lokasiItem: 'Setujui anggaran', kategori: 'Keuangan', tujuanDivisi: 'Owner', buktiFoto: 'https://drive.google.com/file/d/uji/view' });
  expect((await request.post(minta.url, minta.opsi)).status()).toBe(200);
  await context.clearCookies(); // cookie Clerk dev dari peran sebelumnya membuat handshake gagal
  await context.addCookies([{ name: 'dev_role', value: 'owner', url: baseURL! }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ops');
  const kartu = page.locator('.wo-kartu', { hasText: 'Setujui anggaran' });
  const id = Number((await kartu.getByRole('button').getAttribute('aria-label'))!.replace(/\D/g, ''));
  const selesai = await context.request.post('/api/ops/joblist/status', { data: { id, status: 'Complete' } });
  expect(selesai.status()).toBe(403);

  page.on('dialog', (d) => d.accept());
  await kartu.getByRole('button').click();
  await page.getByLabel('Alasan (wajib bila ditolak)').fill('Anggaran bulan ini habis');
  await page.screenshot({ path: 'e2e/.tmp/putusan-owner.png' });
  await page.getByRole('button', { name: 'Tolak' }).click();
  await expect(page.locator('.wo-kolom').nth(2)).toContainText('Ditolak');

  await context.clearCookies(); // cookie Clerk dev dari peran sebelumnya membuat handshake gagal
  await context.addCookies([{ name: 'dev_role', value: 'admin', url: baseURL! }]);
  await page.goto('/ops');
  const pengajuan = page.getByRole('region', { name: 'Pengajuan saya' });
  await expect(pengajuan).toContainText('Alasan: Anggaran bulan ini habis');
  await page.waitForTimeout(1500);
  await pengajuan.screenshot({ path: 'e2e/.tmp/pengajuan.png' });
});

test('Sales mengajukan ke Owner, disetujui, hasilnya terlihat di beranda Sales', async ({ context, page, request, baseURL }) => {
  test.skip(!process.env.E2E_CHANNEL, 'butuh browser: E2E_CHANNEL=chrome');
  const minta = kirim('sales', 'pengajuan-owner', { ...dasar, lokasiItem: 'Cetak brosur', kategori: 'Keuangan', buktiFoto: 'https://drive.google.com/file/d/uji/view' });
  const res = await request.post(minta.url, minta.opsi);
  expect(res.status(), await res.text()).toBe(200);

  page.on('dialog', (d) => d.accept());
  await page.setViewportSize({ width: 1440, height: 900 });
  await context.addCookies([{ name: 'dev_role', value: 'owner', url: baseURL! }]);
  await page.goto('/ops');
  await page.locator('.wo-kartu', { hasText: 'Cetak brosur' }).getByRole('button').click();
  await page.getByRole('button', { name: 'Setujui' }).click();
  await expect(page.locator('.wo-kolom').nth(2)).toContainText('Disetujui');

  await context.clearCookies();
  await context.addCookies([{ name: 'dev_role', value: 'sales', url: baseURL! }]);
  await page.goto('/ops');
  const pengajuan = page.getByRole('region', { name: 'Pengajuan saya' });
  await expect(pengajuan).toContainText('Cetak brosur');
  await expect(pengajuan).toContainText('Disetujui');
  await page.goto('/ops/m/pengajuan-owner');
  await expect(page.getByLabel(/Perihal/)).toBeVisible();
});
