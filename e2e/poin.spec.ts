import berkas from 'node:path';
import { createClient } from '@libsql/client';
import { test, expect, type Page } from '@playwright/test';

/* Alur layar Aturan Poin dan Pelanggaran. SHOT_DIR=<folder> menyimpan tangkapan layar. */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmIvgAAAABJRU5ErkJggg==', 'base64');

/** db/seed/awal.sql belum mengisi angka umum poin (hanya migrasi 040), jadi diisi di sini. */
async function setelPoin(berlakuSejak: string) {
  const db = createClient({ url: `file:${berkas.join(process.cwd(), 'e2e/.tmp/uji.db').split(berkas.sep).join('/')}` });
  const angka = { masa_hangus_hari: 90, hari_bersih: 30, turun: 1, jendela_eskalasi_hari: 7, eskalasi: 1, jam_pemberitahuan: 24, jam_keberatan: 48, jam_keputusan: 48, hari_bayar_denda: 7, berlaku_sejak: berlakuSejak };
  for (const [k, v] of Object.entries(angka)) {
    await db.execute({ sql: 'INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', args: [`poin_${k}`, String(v)] });
  }
  // otomasi-inspeksi.spec menyisipkan sanksi lunas tanpa catatan (pelanggaran_id = 1); tanpa ini ia menempel di catatan pertama di sini.
  await db.execute("DELETE FROM sanksi_penghuni WHERE nama = 'Denda uji'");
  db.close();
}

async function buka(page: Page, path: string, peran: string) {
  const galat: string[] = [];
  // Diabaikan: Clerk gagal dengan kunci tiruan uji (di CI skripnya tidak termuat), dan font Google dari tema lain diblokir CSP.
  const catat = (teks: string) => { if (!/clerk|fonts\.googleapis/i.test(teks)) galat.push(teks); };
  page.on('pageerror', (e) => catat(e.message));
  page.on('console', (m) => { if (m.type() === 'error') catat(`${m.text()} @ ${m.location().url}`); });
  page.on('dialog', (d) => d.accept());
  await page.context().addCookies([{ name: 'dev_role', value: peran, url: 'http://localhost:3100' }]);
  await page.goto(path, { waitUntil: 'load' });
  return galat;
}

async function potret(page: Page, nama: string) {
  // Tunggu animasi masuk selesai supaya gambarnya tidak setengah jalan.
  await page.waitForTimeout(1300);
  const lebih = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(lebih, `${nama}: ada scroll horizontal`).toBeLessThanOrEqual(0);
  // Halaman harus selebar area kontennya, juga di desktop.
  const sisa = await page.locator('.pn').evaluate((el) => {
    const induk = el.closest('.content')!;
    const g = getComputedStyle(induk);
    return induk.clientWidth - parseFloat(g.paddingLeft) - parseFloat(g.paddingRight) - el.getBoundingClientRect().width;
  });
  expect(sisa, `${nama}: halaman tidak selebar kontennya`).toBeLessThanOrEqual(1);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${nama}.png` });
}

for (const [layar, lebar, tinggi] of [['hp', 375, 812], ['desktop', 1366, 800]] as const) {
  test.describe(layar, () => {
    test.use({ viewport: { width: lebar, height: tinggi } });

    test('aturan poin: cari, ubah, tambah, sakelar, tangga, angka umum', async ({ page }) => {
      await setelPoin('');
      const galat = await buka(page, '/ops/admin/aturan-poin', 'owner');
      await expect(page.getByRole('button', { name: /^R1 / })).toBeVisible();
      await potret(page, `${layar}-aturan-daftar`);

      await page.getByRole('button', { name: /^sedang \d/i }).click();
      await page.getByRole('button', { name: /^S1 / }).click();
      const panel = page.getByRole('complementary');
      await expect(panel.getByRole('heading', { name: 'Ubah S1' })).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Simpan' })).toBeDisabled();
      await panel.getByLabel('Bukti yang sah').fill(`Foto uji ${layar}`);
      await potret(page, `${layar}-aturan-ubah`);
      await expect(panel.getByRole('button', { name: 'Simpan' })).toBeInViewport();
      await panel.getByRole('button', { name: 'Simpan' }).click();
      await expect(page.getByText('S1 tersimpan.')).toBeVisible();
      await expect(panel.getByRole('heading', { name: 'Ubah S1' })).toHaveCount(0);

      await page.getByRole('button', { name: 'Tambah', exact: true }).click();
      await panel.getByLabel('Nama pelanggaran').fill(`Aturan uji ${layar}`);
      await panel.getByRole('button', { name: 'Per satuan' }).click();
      await panel.getByRole('button', { name: 'Simpan' }).click();
      await expect(panel.getByText('Isi nominal denda.')).toBeVisible();
      await panel.getByRole('button', { name: 'Tidak ada' }).click();
      await panel.getByRole('button', { name: 'Simpan' }).click();
      await expect(page.getByRole('button', { name: new RegExp(`Aturan uji ${layar}`) })).toBeVisible();

      // Yang diketuk penghuni layar adalah label sakelarnya.
      const sakelar = page.locator('label.switch', { has: page.getByRole('checkbox', { name: 'R2 aktif' }) });
      await sakelar.click();
      await expect(page.getByText('R2 dinonaktifkan.')).toBeVisible();
      await sakelar.click();
      await expect(page.getByText('R2 diaktifkan.')).toBeVisible();

      await page.getByRole('searchbox', { name: 'Cari pelanggaran' }).fill('menginap');
      await expect(page.getByRole('button', { name: /^B1 / })).toBeVisible();

      await page.getByRole('button', { name: 'Tangga sanksi' }).click();
      await potret(page, `${layar}-tangga`);
      await page.getByRole('button', { name: /SP II/ }).first().click();
      await expect(page.locator('.pn-bubble')).toContainText('Keberatan dapat disampaikan');
      await potret(page, `${layar}-tangga-ubah`);
      await panel.getByRole('button', { name: 'Batal' }).click();

      await page.getByRole('button', { name: 'Angka umum' }).click();
      await page.getByLabel('Poin mulai berlaku').fill('2026-01-01');
      await potret(page, `${layar}-umum`);
      const bar = page.getByText('1 perubahan belum disimpan');
      await expect(bar).toBeInViewport();
      await page.getByRole('button', { name: 'Simpan' }).click();
      await expect(page.getByText('Angka umum tersimpan.')).toBeVisible();
      await expect(page.getByText('Poin belum berlaku;')).toHaveCount(0);
      expect(galat).toEqual([]);
    });

    test('pelanggaran: urut nomor kamar, kartu poin menyaring daftar', async ({ page }) => {
      await setelPoin('2026-01-01');
      const db = createClient({ url: `file:${berkas.join(process.cwd(), 'e2e/.tmp/uji.db').split(berkas.sep).join('/')}` });
      for (const [id, nama, kamar] of [['UJI-K10', 'Uji Sepuluh', '10'], ['UJI-K2', 'Uji Dua', '2']]) {
        await db.execute({ sql: "INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES (?, ?, ?, '2026-01-01')", args: [id, nama, kamar] });
      }
      try {
        const galat = await buka(page, '/ops/m/pelanggaran-peraturan', 'owner');
        const urut = async (baris: string) => (await page.locator(baris).allInnerTexts()).map((s) => /Uji Dua|Uji Sepuluh/.exec(s)?.[0]).filter(Boolean);

        await page.getByRole('button', { name: 'Catat baru' }).click();
        expect(await urut('.pn-pilih')).toEqual(['Uji Dua', 'Uji Sepuluh']);

        await page.getByRole('button', { name: 'Riwayat' }).click();
        const kartu = page.getByRole('group', { name: 'Saring menurut poin' }).getByRole('button');
        await expect(kartu).toHaveCount(3);
        expect(await urut('.pn-orang')).toEqual(['Uji Dua', 'Uji Sepuluh']);
        const semua = await page.locator('.pn-orang').count();
        const angka = (await kartu.locator('b').allInnerTexts()).map(Number);
        expect(angka[0] + angka[1] + angka[2]).toBe(semua);
        await potret(page, `${layar}-kartu`);

        const aman = kartu.filter({ hasText: 'Aman' });
        await aman.click();
        await expect(aman).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.pn-orang')).toHaveCount(angka[0]);
        for (const isi of await page.locator('.pn-orang').allInnerTexts()) expect(isi).toMatch(/(^|\D)0 poin/);
        await potret(page, `${layar}-kartu-aman`);
        await aman.click();
        await expect(page.locator('.pn-orang')).toHaveCount(semua);
        expect(galat).toEqual([]);
      } finally {
        await db.execute("DELETE FROM occupancy_history WHERE id_penghuni IN ('UJI-K10', 'UJI-K2')");
        db.close();
      }
    });

    test('pelanggaran: catat, beritahu, keberatan, putuskan, selesaikan sanksi', async ({ page }) => {
      await setelPoin('2026-01-01');
      const galat = await buka(page, '/ops/m/pelanggaran-peraturan', 'owner');
      await page.getByRole('button', { name: 'Catat baru' }).click();
      await potret(page, `${layar}-catat-awal`);
      await page.getByRole('button', { name: /Penghuni Tagihan/ }).click();
      await page.getByRole('searchbox', { name: 'Cari pelanggaran' }).fill('S2');
      await page.getByRole('button', { name: /^S2 / }).click();
      await page.getByLabel('Apa yang terjadi').fill(`Kompor menyala ${layar}`);
      await page.locator('input[type=file]').setInputFiles({ name: 'bukti.png', mimeType: 'image/png', buffer: PNG });
      await expect(page.getByRole('img', { name: 'Foto bukti' })).toBeVisible();
      await expect(page.getByText(/\d+ → \d+ poin/)).toBeVisible();
      const catat = page.getByRole('button', { name: 'Catat pelanggaran' });
      await expect(catat).toBeEnabled();
      await potret(page, `${layar}-catat-isi`);
      await expect(catat).toBeInViewport();
      await catat.click();

      await expect(page.getByRole('heading', { name: 'Tercatat' })).toBeVisible();
      await potret(page, `${layar}-tercatat`);
      await page.getByRole('button', { name: 'Sudah saya kirim' }).click();
      await expect(page.getByText(/Berlaku otomatis setelah/)).toBeVisible();
      await page.getByRole('button', { name: 'Lihat antrean' }).click();

      await page.getByRole('button', { name: 'Catat keberatan' }).click();
      await page.getByLabel('Alasan keberatan penghuni').fill('Bukan saya');
      await page.getByRole('button', { name: 'Simpan keberatan' }).click();
      await expect(page.getByRole('heading', { name: /Keberatan menunggu keputusan/ })).toBeVisible();
      await potret(page, `${layar}-antrean`);
      await page.getByRole('button', { name: 'Tetap berlaku' }).click();
      await expect(page.getByRole('heading', { name: /Sanksi belum dilaksanakan/ })).toBeVisible();
      await page.getByRole('button', { name: 'Tandai selesai' }).first().click();
      await expect(page.getByText('Sanksi ditandai selesai.')).toBeVisible();

      // Denda uang (B1): berlakukan lalu catat pembayarannya.
      await page.getByRole('button', { name: 'Catat baru' }).click();
      await page.getByRole('button', { name: /Penghuni Tagihan/ }).click();
      await page.getByRole('searchbox', { name: 'Cari pelanggaran' }).fill('B1');
      await page.getByRole('button', { name: /^B1 / }).click();
      await page.getByLabel(/Jumlah malam/).fill('1');
      await page.getByLabel('Apa yang terjadi').fill('Teman menginap');
      await page.getByLabel('Saksi').fill('Staff');
      await catat.click();
      await page.getByRole('button', { name: 'Sudah saya kirim' }).click();
      await page.getByRole('button', { name: 'Lihat antrean' }).click();
      await page.getByRole('button', { name: 'Catat keberatan' }).click();
      await page.getByLabel('Alasan keberatan penghuni').fill('Sudah pulang');
      await page.getByRole('button', { name: 'Simpan keberatan' }).click();
      await page.getByRole('button', { name: 'Tetap berlaku' }).click();
      await expect(page.getByText('Catatan diberlakukan.').last()).toBeVisible();
      const kartuDenda = page.getByRole('article').filter({ hasText: 'B1 ·' }).first();
      await kartuDenda.getByRole('combobox').selectOption({ index: 1 });
      await potret(page, `${layar}-denda`);
      await kartuDenda.getByRole('button', { name: 'Catat dibayar' }).click();
      await expect(page.getByText('Pembayaran denda dicatat.')).toBeVisible();

      await page.getByRole('button', { name: 'Riwayat' }).click();
      await page.getByRole('button', { name: /Penghuni Tagihan/ }).click();
      await potret(page, `${layar}-riwayat`);
      await page.getByText('Detail dan bukti').first().click();
      // B1 dendanya sudah dibayar: server menolak, dan pesannya harus terlihat (tidak tertutup top bar).
      await page.getByRole('button', { name: 'Void catatan' }).first().click();
      await page.getByLabel(/Alasan void/).fill('Salah catat');
      await page.getByRole('button', { name: 'Void catatan ini' }).click();
      const galatServer = page.getByRole('alert').filter({ hasText: 'sudah dibayar' });
      await expect(galatServer).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await potret(page, `${layar}-galat`);
      expect(await galatServer.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }), 'pesan galat tertutup elemen lain').toBe(true);
      galat.length = 0; // penolakan 400 di atas memang disengaja
      await page.getByRole('button', { name: 'Batal' }).click();

      await page.getByText('Detail dan bukti').nth(1).click();
      await page.getByRole('button', { name: 'Void catatan' }).nth(1).click();
      await page.getByLabel(/Alasan void/).fill('Salah catat');
      await page.getByRole('button', { name: 'Void catatan ini' }).click();
      await expect(page.getByText('Catatan di-void.')).toBeVisible();

      await page.context().addCookies([{ name: 'dev_role', value: 'admin', url: 'http://localhost:3100' }]);
      await page.reload({ waitUntil: 'load' });
      await page.getByRole('button', { name: 'Riwayat' }).click();
      await page.getByRole('button', { name: /Penghuni Tagihan/ }).click();
      await page.getByText('Detail dan bukti').first().click();
      await expect(page.getByRole('button', { name: 'Void catatan' })).toHaveCount(0);
      expect(galat).toEqual([]);
    });
  });
}

test('admin hanya bisa melihat aturan poin', async ({ page }) => {
  await setelPoin('');
  const galat = await buka(page, '/ops/admin/aturan-poin', 'admin');
  await page.getByRole('button', { name: /^R1 / }).click();
  await expect(page.getByRole('heading', { name: 'Lihat R1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simpan' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tambah', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Nama pelanggaran')).toBeDisabled();
  expect(galat).toEqual([]);
});
