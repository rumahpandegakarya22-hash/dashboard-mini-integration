import { test, expect, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { fmtTanggal, hariIniIso } from '../src/lib/format-tanggal';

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
  // Banner mode tanpa kunci Clerk kadang terbuka dan menutupi tombol.
  // Bukan addStyleTag: ia ikut gagal bila pesan CSP dari skrip Clerk (kunci dummy di CI) muncul bersamaan.
  await page.evaluate(() => document.head.appendChild(document.createElement('style')).append('#clerk-components { display: none !important; }'));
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
  await page.getByLabel('Divisi pengeluar biaya').selectOption('Admin');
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
  await page.getByLabel('Divisi pengeluar biaya').selectOption('Admin');
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tersimpan' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Rp400.000' })).toBeVisible();
});

test('sesudah isi ulang tersimpan, form kembali kosong dan bertanggal hari ini', async ({ page, request }) => {
  const hariIni = hariIniIso();
  const res = await kirim(request, 'finance', { jenis: 'prive', kas: 1002, nominal: 222 }, { tanggal: `${hariIni.slice(0, 8)}01`, keterangan: 'Tanggal lama' });
  expect(res.status()).toBe(200);
  await bukaSebagai(page, 'finance');
  page.on('dialog', (d) => void d.accept('salah tanggal'));
  const baris = page.getByRole('row').filter({ hasText: 'Tanggal lama' }).filter({ hasNotText: 'Pembatalan:' });
  await baris.getByRole('button', { name: 'Batalkan dan isi ulang' }).click();
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tersimpan' })).toBeVisible();
  await page.getByRole('button', { name: 'Uang keluar' }).click();
  await page.getByLabel('Kejadian').selectOption('prive');
  await expect(page.locator('#trx-tanggal')).toContainText(fmtTanggal(hariIni));
  await page.getByRole('button', { name: 'Buku', exact: true }).click();
  await page.getByRole('button', { name: 'Transaksi', exact: true }).click();
  await expect(page.getByLabel('Kejadian')).toHaveCount(0);
});

test('saldo awal tidak bisa dibatalkan Finance', async ({ page }) => {
  await bukaSebagai(page, 'finance');
  const awal = page.getByRole('row').filter({ hasText: 'Rp10.000.000' });
  await expect(awal).toBeVisible();
  await expect(awal.getByRole('button')).toHaveCount(0);
});

test('tambah akun lalu muncul di form beban', async ({ page }) => {
  await bukaSebagai(page, 'finance');
  await page.getByRole('button', { name: 'Akun', exact: true }).click();
  await page.getByLabel('Nama akun').fill('Beban Uji Layar');
  await page.getByLabel('Jenis akun').selectOption({ label: 'Beban' });
  await page.getByRole('button', { name: 'Tambah akun' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Beban Uji Layar' })).toBeVisible();
  await page.getByRole('button', { name: 'Transaksi', exact: true }).click();
  await page.getByRole('button', { name: 'Uang keluar' }).click();
  await page.getByLabel('Kejadian').selectOption('beban');
  await page.getByLabel('Jenis beban').selectOption({ label: 'Beban Uji Layar' });
});

test('neraca saldo menampilkan total debit = total kredit', async ({ page }) => {
  await bukaSebagai(page, 'finance');
  await page.getByRole('button', { name: 'Buku', exact: true }).click();
  await page.getByRole('button', { name: 'Neraca saldo' }).click();
  const total = page.getByRole('row').filter({ hasText: 'Total' });
  await expect(total).toBeVisible();
  const sel = await total.getByRole('cell').allTextContents();
  expect(sel.at(-1)).toBe(sel.at(-2));
  expect(sel.at(-1)).toMatch(/^Rp[1-9]/);
});

test('buku besar menampilkan saldo berjalan', async ({ page }) => {
  await bukaSebagai(page, 'finance');
  await page.getByRole('button', { name: 'Buku', exact: true }).click();
  await page.getByRole('button', { name: 'Buku besar' }).click();
  await page.getByLabel('Akun').selectOption({ label: 'Bank Operasional' });
  await expect(page.getByRole('row').filter({ hasText: 'Saldo awal bulan' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Token listrik uji' }).first()).toBeVisible();
});

test('admin ditolak di API akun dan buku', async ({ request }) => {
  expect((await request.get('/api/ops/keuangan/akun', hdr('admin'))).status()).toBe(403);
  expect((await request.post('/api/ops/keuangan/akun', { ...hdr('admin'), data: { nama: 'x', kelompok: 'Beban', arusKas: 'Operasi', kasBank: false } })).status()).toBe(403);
  expect((await request.delete('/api/ops/keuangan/akun', { ...hdr('admin'), data: { kode: 5001 } })).status()).toBe(403);
  expect((await request.get('/api/ops/keuangan/buku?lihat=neraca&sampai=2026-12-31', hdr('admin'))).status()).toBe(403);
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

test('admin menerbitkan sewa lalu mencicil sampai lunas', async ({ page }) => {
  await bukaSebagai(page, 'admin');
  await expect(page.getByRole('button', { name: 'Tagihan', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buku', exact: true })).toHaveCount(0);

  await page.getByLabel('Yang dicatat').selectOption('sewa');
  const pilihan = page.getByLabel('Penghuni').locator('option', { hasText: 'Penghuni Tagihan' });
  await page.getByLabel('Penghuni').selectOption((await pilihan.getAttribute('value'))!);
  await page.getByLabel('Lama sewa').selectOption('1');
  await page.getByRole('button', { name: 'Hitung' }).click();
  await expect(page.locator('dl.card dt', { hasText: 'Grand Total' })).toBeVisible();
  await expect(page.locator('dl.card dd').last()).toHaveText('Rp1.500.000');
  // Tagihan hanya dibuat bersama pembayarannya.
  await expect(page.getByLabel('Pembayaran').locator('option')).toHaveText(['Pilih…', 'Lunas', 'Cicil']);
  await page.getByLabel('Pembayaran').selectOption('cicil');
  await page.getByLabel('Uang diterima (cicilan 1)').fill('500000');
  await expect(page.getByLabel('Nominal cicilan 2')).toHaveValue('1.000.000');
  await page.getByLabel('Nominal cicilan 2').fill('900000');
  const terbit = page.getByRole('button', { name: 'Simpan', exact: true });
  await page.getByLabel('Masuk ke').selectOption({ label: 'Bank Operasional' });
  await page.locator('#tgh-lampiran').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: PNG });
  await expect(terbit).toBeDisabled();
  await page.getByLabel('Nominal cicilan 2').fill('1000000');
  await terbit.click();
  const baris = page.getByRole('row').filter({ hasText: 'INV/99/TDU' });
  await expect(baris).toContainText('Cicilan berikutnya');
  await expect(baris).toContainText('Rp1.000.000');

  const bayar = async (nominal: string) => {
    await baris.getByRole('button', { name: 'Bayar', exact: true }).click();
    await page.getByLabel('Nominal dibayar').fill(nominal);
    await page.getByLabel('Masuk ke').selectOption({ label: 'Bank Operasional' });
    await page.locator('#byr-lampiran').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: PNG });
  };
  const simpan = page.getByRole('button', { name: 'Simpan pembayaran' });
  await bayar('2000000');
  await expect(page.getByText('Melebihi sisa tagihan Rp1.000.000.')).toBeVisible();
  await expect(simpan).toBeDisabled();
  await bayar('1000000');
  await simpan.click();
  await expect(baris).toContainText('Lunas');
});

test('listrik langsung lunas, dan sewa dicicil sekali simpan dengan jadwal cicilan', async ({ page }) => {
  test.skip(process.env.E2E_BUKU_BARU === '');
  await bukaSebagai(page, 'admin');
  const pilihPenghuni = async () => {
    const pilihan = page.getByLabel('Penghuni').locator('option', { hasText: 'Penghuni Tagihan' });
    await page.getByLabel('Penghuni').selectOption((await pilihan.getAttribute('value'))!);
  };
  const unggah = async () => {
    await page.getByLabel('Masuk ke').selectOption({ label: 'Bank Operasional' });
    await page.locator('#tgh-lampiran').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: PNG });
  };
  const simpan = page.getByRole('button', { name: 'Simpan', exact: true });

  await page.getByLabel('Yang dicatat').selectOption('lain');
  await pilihPenghuni();
  await page.getByLabel('Jenis tagihan').selectOption('listrik');
  await page.getByLabel('Nominal').fill('40000');
  await page.getByLabel('Keterangan').fill('Listrik lunas');
  await expect(simpan).toBeDisabled();
  await page.getByLabel('Pembayaran').selectOption('lunas');
  await unggah();
  await simpan.click();
  await expect(page.getByRole('row').filter({ hasText: 'Listrik lunas' })).toContainText('Lunas');

  await page.getByLabel('Yang dicatat').selectOption('sewa');
  await pilihPenghuni();
  await page.getByLabel('Lama sewa').selectOption('1');
  await page.getByRole('button', { name: 'Hitung' }).click();
  await expect(page.locator('dl.card dd').last()).toHaveText('Rp1.500.000');
  await page.getByLabel('Pembayaran').selectOption('cicil');
  await unggah();
  await expect(simpan).toBeDisabled();
  await page.getByLabel('Uang diterima (cicilan 1)').fill('1000000');
  await page.getByLabel('Jumlah cicilan').selectOption('3');
  await expect(page.getByLabel('Nominal cicilan 2')).toHaveValue('250.000');
  await page.getByLabel('Nominal cicilan 2').fill('300000');
  await expect(page.getByLabel('Nominal cicilan 3')).toHaveValue('200.000');
  await simpan.click();
  const baris = page.getByRole('row').filter({ hasText: 'Cicilan berikutnya' }).filter({ hasText: 'Rp1.500.000' });
  await expect(baris).toContainText('Rp500.000');
  await expect(baris).toContainText('Rp300.000');
});

test('tagihan ditolak untuk peran lain', async ({ request }) => {
  expect((await request.get('/api/ops/keuangan/tagihan', hdr('sales'))).status()).toBe(403);
  expect((await request.get('/api/ops/keuangan/tagihan', hdr('admin'))).status()).toBe(200);
});

/* Jalur buku lama tidak punya nota pembelian. */
const bukuLama = process.env.E2E_BUKU_BARU === '';

test('listrik tambahan dan selisih kamar dibayar dengan satu transfer', async ({ page }) => {
  test.skip(bukuLama);
  await bukaSebagai(page, 'admin');
  const terbitkan = async (jenis: string, nominal: string, isi: () => Promise<void>) => {
    await page.getByLabel('Yang dicatat').selectOption('lain');
    const pilihan = page.getByLabel('Penghuni').locator('option', { hasText: 'Penghuni Tagihan' });
    await page.getByLabel('Penghuni').selectOption((await pilihan.getAttribute('value'))!);
    await page.getByLabel('Jenis tagihan').selectOption(jenis);
    await page.getByLabel(jenis === 'selisih_kamar' ? 'Total selisih' : 'Nominal').fill(nominal);
    await isi();
    await page.getByLabel('Pembayaran').selectOption('cicil');
    await page.getByLabel('Uang diterima (cicilan 1)').fill('25000');
    await page.getByLabel('Masuk ke').selectOption({ label: 'Bank Operasional' });
    await page.locator('#tgh-lampiran').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tersimpan' })).toBeVisible();
  };
  await terbitkan('listrik', '75000', async () => { await page.getByLabel('Keterangan').fill('Listrik uji'); });
  await terbitkan('selisih_kamar', '600000', async () => {
    await page.getByLabel('Dibagi ke').selectOption('3');
    await expect(page.getByText('Sekitar Rp200.000 per bulan.')).toBeVisible();
  });
  const listrik = page.getByRole('row').filter({ hasText: 'Listrik uji' });
  const selisih = page.getByRole('row').filter({ hasText: 'Selisih pindah kamar' });
  await listrik.getByRole('button', { name: 'Bayar', exact: true }).click();
  await page.getByRole('checkbox', { name: /Selisih pindah kamar/ }).check();
  await expect(page.getByText('Terima Rp625.000.')).toBeVisible();
  await page.getByLabel('Masuk ke').selectOption({ label: 'Bank Operasional' });
  await page.locator('#byr-lampiran').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: PNG });
  const axe = await new AxeBuilder({ page }).include('form.card fieldset').analyze();
  expect(axe.violations).toEqual([]);
  await page.getByRole('button', { name: 'Simpan pembayaran' }).click();
  await expect(listrik).toContainText('Lunas');
  await expect(selisih).toContainText('Lunas');
});

test('menu Keuangan baru tidak aktif selama BUKU_BARU kosong', async ({ page, request }) => {
  test.skip(!bukuLama);
  await bukaSebagai(page, 'owner');
  await expect(page.getByRole('link', { name: 'Keuangan', exact: true })).toHaveCount(0);
  await page.goto('/ops/keuangan');
  await expect(page.getByText('Menu Keuangan baru belum diaktifkan.')).toBeVisible();
  const r = await request.get('/api/ops/keuangan/buku?lihat=neraca&sampai=2026-12-31', hdr('owner'));
  expect(r.status()).toBe(409);
});

test('nota pembelian di Inventory dilengkapi di Keuangan, pemakaian tanpa work order', async ({ page, request }) => {
  test.skip(bukuLama);
  await page.context().addCookies([{ name: 'dev_role', value: 'owner', url: 'http://localhost:3100' }]);
  const lama = await request.post('/api/inventory/transactions', { ...hdr('owner'), data: { materialId: 1, type: 'PURCHASE', quantity: 1, totalPrice: 1000 } });
  expect(lama.status()).toBe(400);

  await page.goto('/inventory/purchases');
  await page.getByLabel('Barang 1', { exact: true }).selectOption({ label: 'Sabun Uji (botol)' });
  await page.getByLabel('Jumlah 1').fill('5');
  await page.getByLabel('Harga total 1').fill('100000');
  await page.locator('input[type=file]').setInputFiles({ name: 'nota.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByAltText('Pratinjau lampiran')).toBeVisible();
  const simpan = page.getByRole('button', { name: 'Simpan nota' });
  await page.getByLabel('Total di nota').fill('90000');
  await expect(simpan).toBeDisabled();
  await page.getByLabel('Total di nota').fill('100000');
  await simpan.click();
  await expect(page.getByRole('status').filter({ hasText: 'Nota tersimpan' })).toBeVisible();

  await page.goto('/ops/keuangan');
  await page.getByRole('button', { name: 'Pembelian', exact: true }).click();
  const nota = page.getByRole('group', { name: /^Nota .*Rp100\.000/ });
  await nota.getByLabel('Sumber dana').selectOption({ label: 'Bank Operasional' });
  await nota.locator('input[type=file]').setInputFiles({ name: 'bayar.png', mimeType: 'image/png', buffer: PNG });
  await nota.getByRole('button', { name: 'Lengkapi' }).click();
  await expect(page.getByText('Semua pembelian sudah punya sumber dana.')).toBeVisible();

  const pakai = await request.post('/api/ops/submit/pemakaian-stok-cleaning', {
    ...hdr('operasional'), data: { requestId: `e2e-pakai-${Date.now()}`, values: { material: '1', jumlah: '2' } }
  });
  expect(pakai.status()).toBe(200);
  const hari = hariIniIso();
  const { transaksi } = await (await request.get(`/api/ops/keuangan/buku?lihat=jurnal&dari=${hari}&sampai=${hari}`, hdr('owner'))).json();
  const nominal = (jenis: string) => transaksi.filter((t: { jenis: string }) => t.jenis === jenis)
    .map((t: { baris: { debit: number }[] }) => t.baris.reduce((n, b) => n + b.debit, 0));
  expect(nominal('lengkapi_beli')).toEqual([100_000]);
  expect(nominal('pemakaian')).toEqual([40_000]);
  await page.reload();
  await page.getByRole('button', { name: 'Pembelian', exact: true }).click();
  const isi = page.getByRole('group', { name: /^Isi nota .*Rp100\.000/ });
  await isi.getByRole('button', { name: 'Ubah' }).click();
  await isi.getByLabel('Harga total Sabun Uji').fill('120000');
  await isi.getByRole('button', { name: 'Simpan perubahan' }).click();
  await expect(page.getByRole('group', { name: /^Isi nota .*Rp120\.000/ })).toBeVisible();
  const db = createClient({ url: `file:${path.join(process.cwd(), 'e2e/.tmp/uji.db').split(path.sep).join('/')}` });
  expect(Number((await db.execute("SELECT COUNT(*) AS n FROM work_orders WHERE kategori = 'Pemakaian Stok'")).rows[0].n)).toBe(0);
  db.close();
});

test('tutup bulan: cocokkan, kunci, jurnal ditolak, hanya Owner membuka', async ({ page, request }) => {
  test.skip(bukuLama);
  const [y, m] = hariIniIso().split('-').map(Number);
  const periode = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const masuk = { jenis: 'modal', akun: 3001, kas: 1001, nominal: 250_000 };
  expect((await kirim(request, 'owner', masuk, { tanggal: `${periode}-15` })).status()).toBe(200);

  await bukaSebagai(page, 'finance');
  await page.getByRole('button', { name: 'Tutup bulan', exact: true }).click();
  await page.getByLabel('Bulan', { exact: true }).fill(periode);
  const tombol = page.getByRole('button', { name: 'Kunci periode' });
  await expect(tombol).toBeDisabled();
  const kas = page.getByRole('group', { name: 'Kas', exact: true });
  await kas.getByLabel('Saldo di rekening atau kas').fill('250000');
  await kas.getByRole('button', { name: 'Simpan saldo' }).click();
  await expect(tombol).toBeEnabled();
  page.once('dialog', (d) => void d.accept());
  await tombol.click();
  await expect(page.getByText('Periode ini terkunci.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buka kunci' })).toHaveCount(0);

  const ditolak = await kirim(request, 'owner', masuk, { tanggal: `${periode}-16` });
  expect((await ditolak.json()).kode).toBe('TERKUNCI');
  const buka = { data: { aksi: 'buka', periode, alasan: 'uji' } };
  expect((await request.post('/api/ops/keuangan/tutup', { ...hdr('finance'), ...buka })).status()).toBe(403);
  expect((await request.post('/api/ops/keuangan/tutup', { ...hdr('owner'), ...buka })).status()).toBe(200);
});

test('tab laporan: lima laporan tampil dan PDF-nya jadi', async ({ page, request }) => {
  test.skip(bukuLama);
  await bukaSebagai(page, 'finance');
  await page.getByRole('group', { name: 'Bagian menu keuangan' }).getByRole('button', { name: 'Laporan', exact: true }).click();
  await expect(page.getByText('Sementara:')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Unduh PDF/ })).toHaveCount(5);
  const periode = hariIniIso().slice(0, 7);
  for (const jenis of ['LabaRugi', 'Ekuitas', 'Neraca', 'Cashflow', 'CALK']) {
    const res = await request.get(`/api/ops/admin/laporan-keuangan/pdf?periode=${periode}&jenis=${jenis}`, hdr('finance'));
    expect(res.status(), jenis).toBe(200);
    expect((await res.body()).subarray(0, 4).toString()).toBe('%PDF');
  }
  expect((await request.get(`/api/ops/admin/laporan-keuangan/pdf?periode=${periode}&jenis=CALK`, hdr('sales'))).status()).toBe(403);
});


test('beban dari joblist Finance menutup WO dan memberi nomor nota', async ({ page }) => {
  test.skip(bukuLama);
  const db = createClient({ url: `file:${path.join(process.cwd(), 'e2e/.tmp/uji.db').split(path.sep).join('/')}` });
  const ins = await db.execute({
    sql: `INSERT INTO work_orders (tanggal_input, petugas, divisi_asal, lokasi_item, kategori, deskripsi, prioritas, tujuan_divisi, status, nominal)
          VALUES (?, 'u', 'Maintenance', 'A1', 'Perbaikan', 'Ganti keran', 'Sedang', 'Finance', 'Pending', 150000)`,
    args: [hariIniIso()]
  });
  const woId = Number(ins.lastInsertRowid);
  await page.context().addCookies([{ name: 'dev_role', value: 'finance', url: 'http://localhost:3100' }]);
  await page.goto(`/ops/m/aktivitas-finansial?woId=${woId}&tanggal=${hariIniIso()}&nominal=150000`);
  await expect(page).toHaveURL(/\/ops\/keuangan\?woId=\d+$/, { timeout: 20_000 });
  await expect(page.getByLabel('Divisi pengeluar biaya')).toHaveValue('Maintenance');
  await expect(page.getByLabel(/^Nominal/)).toHaveValue('150.000');
  await expect(page.getByLabel('Keterangan')).toHaveValue('Ganti keran — A1');
  await page.getByLabel('Jenis beban').selectOption({ label: 'Beban Listrik' });
  await page.getByLabel('Sumber dana').selectOption({ label: 'Bank Operasional' });
  await page.locator('input[type=file]').setInputFiles({ name: 'nota.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /Nomor nota NOTA-\d{4}-Maintenance-\d{3}/ })).toBeVisible();
  expect(String((await db.execute({ sql: 'SELECT status FROM work_orders WHERE id = ?', args: [woId] })).rows[0].status)).toBe('Complete');
  const nota = (await db.execute("SELECT id_dokumen, link_drive FROM dokumen WHERE id_dokumen LIKE 'NOTA-%-Maintenance-%'")).rows;
  expect(nota.length).toBeGreaterThan(0);
  expect(String(nota[0].link_drive)).toMatch(/^\/api\/ops\/berkas\/r2_/);
  db.close();
});

test('beban tanpa divisi ditolak server', async ({ request }) => {
  test.skip(bukuLama);
  const res = await kirim(request, 'finance', { jenis: 'beban', akun: 5002, sumber: 1002, nominal: 777 });
  expect(res.status()).toBe(400);
});

test('modul pencatatan lama mati: 410 di server, hilang dari menu, halaman dialihkan', async ({ page, request }) => {
  test.skip(bukuLama);
  for (const id of ['pembayaran-sewa', 'pendapatan-non-sewa', 'aktivitas-finansial', 'pengeluaran']) {
    const res = await request.post(`/api/ops/submit/${id}`, { ...hdr('finance'), data: { requestId: randomUUID(), values: {} } });
    expect(res.status(), id).toBe(410);
  }
  expect((await request.get('/api/ops/admin/riwayat-pembayaran', hdr('finance'))).status()).toBe(410);
  expect((await request.get('/api/ops/admin/laporan-keuangan', hdr('finance'))).status()).toBe(410);
  expect((await request.post('/api/ops/admin/deposit', { ...hdr('finance'), data: { aksi: 'terima', noBooking: 'X', nominal: 1, akunKas: 1002 } })).status()).toBe(410);
  await page.context().addCookies([{ name: 'dev_role', value: 'finance', url: 'http://localhost:3100' }]);
  await page.goto('/ops');
  // Menu Riwayat Pembayaran sengaja tetap ada: halamannya kini membaca buku baru.
  await expect(page.getByRole('link', { name: 'Riwayat Pembayaran' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pencatatan Pengeluaran' })).toHaveCount(0);
  // Handshake Clerk mode dev kadang menahan satu navigasi; ulangi sekali.
  for (let i = 0; i < 2; i++) {
    await page.goto('/ops/m/pengeluaran');
    if (await page.waitForURL(/\/ops\/keuangan$/, { timeout: 15_000 }).then(() => true, () => false)) break;
  }
  await expect(page).toHaveURL(/\/ops\/keuangan$/);
});

test('modul pencatatan lama tetap jalan saat buku lama', async ({ request }) => {
  test.skip(!bukuLama);
  const res = await request.post('/api/ops/submit/pengeluaran', { ...hdr('finance'), data: { requestId: randomUUID(), values: {} } });
  expect(res.status()).not.toBe(410);
});
