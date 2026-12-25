import { test, expect } from '@playwright/test';

const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });
const URL_API = '/api/ops/admin/tipe-kamar';

test('owner bisa buat tipe lalu melihatnya di daftar', async ({ request }) => {
  const nama = `Tipe Uji ${Date.now()}`;
  const tarif = { harga_bulan: 1_500_000, harga_2bulan: 2_900_000, harga_3bulan: 4_300_000, harga_6bulan: 8_400_000, harga_9bulan: 12_300_000, harga_tahun: 16_000_000, ukuran: '3x3', kasur: 'Single' };

  expect((await request.post(URL_API, { ...hdr('admin'), data: { nama, ...tarif } })).status()).toBe(403);

  const buat = await request.post(URL_API, { ...hdr('owner'), data: { nama, ...tarif } });
  expect(buat.status()).toBe(200);
  const { id } = await buat.json();

  const daftar = await (await request.get(URL_API, hdr('owner'))).json();
  expect(daftar.data.some((t: { id: number; nama: string }) => t.id === id && t.nama === nama)).toBe(true);

  expect((await request.post(URL_API, { ...hdr('owner'), data: { nama, ...tarif } })).status()).toBe(409);
  expect((await request.delete(`${URL_API}?id=${id}`, hdr('owner'))).status()).toBe(200);
});

const TARIF = { harga_bulan: 1_500_000, harga_2bulan: 2_900_000, harga_3bulan: 4_300_000, harga_6bulan: 8_400_000, harga_9bulan: 12_300_000, harga_tahun: 16_000_000, ukuran: '3x3', kasur: 'Single' };

test('owner mengubah harga tipe', async ({ request }) => {
  const nama = `Tipe Harga ${Date.now()}`;
  const { id } = await (await request.post(URL_API, { ...hdr('owner'), data: { nama, ...TARIF } })).json();
  try {
    const ubah = await request.patch('/api/ops/admin/kamar', { ...hdr('owner'), data: { tipeId: id, ...TARIF, harga_bulan: 1_800_000 } });
    expect(ubah.status()).toBe(200);
    expect((await ubah.json()).dp).toBe(900_000);

    const daftar = await (await request.get('/api/ops/admin/kamar', hdr('owner'))).json();
    const baris = daftar.data.find((t: { tipeId: number }) => t.tipeId === id);
    expect(baris.hargaBulan).toBe(1_800_000);
    expect(baris.dp).toBe(900_000);
  } finally {
    await request.delete(`${URL_API}?id=${id}`, hdr('owner'));
  }
});

test('hapus tipe yang masih dipakai menampilkan pesan error', async ({ request }) => {
  const nama = `Tipe Dipakai ${Date.now()}`;
  const { id } = await (await request.post(URL_API, { ...hdr('owner'), data: { nama, ...TARIF } })).json();
  let kamar: { noKamar: number; tipeId: number | null } | undefined;
  try {
    kamar = (await (await request.get('/api/ops/admin/kamar-tipe', hdr('owner'))).json()).data[0];
    expect(kamar).toBeTruthy();
    if (!kamar) return;
    const pasang = await request.patch('/api/ops/admin/kamar-tipe', { ...hdr('owner'), data: { noKamar: kamar.noKamar, tipeId: id } });
    expect(pasang.status()).toBe(200);

    const hapus = await request.delete(`${URL_API}?id=${id}`, hdr('owner'));
    expect(hapus.status()).toBe(409);
    expect((await hapus.json()).error).toContain('Tipe masih dipakai oleh');
  } finally {
    if (kamar) await request.patch('/api/ops/admin/kamar-tipe', { ...hdr('owner'), data: { noKamar: kamar.noKamar, tipeId: kamar.tipeId } });
    await request.delete(`${URL_API}?id=${id}`, hdr('owner'));
  }
});
