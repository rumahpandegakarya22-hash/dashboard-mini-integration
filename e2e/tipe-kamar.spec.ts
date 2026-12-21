import { test, expect } from '@playwright/test';

const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });
const URL_API = '/api/ops/admin/tipe-kamar';

test('owner bisa buat tipe lalu melihatnya di daftar', async ({ request }) => {
  const nama = `Tipe Uji ${Date.now()}`;
  const tarif = { harga_bulan: 1_500_000, harga_2bulan: 2_900_000, harga_3bulan: 4_300_000, harga_6bulan: 8_400_000, harga_9bulan: 12_300_000, harga_tahun: 16_000_000 };

  expect((await request.post(URL_API, { ...hdr('admin'), data: { nama, ...tarif } })).status()).toBe(403);

  const buat = await request.post(URL_API, { ...hdr('owner'), data: { nama, ...tarif } });
  expect(buat.status()).toBe(200);
  const { id } = await buat.json();

  const daftar = await (await request.get(URL_API, hdr('owner'))).json();
  expect(daftar.data.some((t: { id: number; nama: string }) => t.id === id && t.nama === nama)).toBe(true);

  expect((await request.post(URL_API, { ...hdr('owner'), data: { nama, ...tarif } })).status()).toBe(409);
  expect((await request.delete(`${URL_API}?id=${id}`, hdr('owner'))).status()).toBe(200);
});
