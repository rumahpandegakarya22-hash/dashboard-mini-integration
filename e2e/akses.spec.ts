import { test, expect } from '@playwright/test';
import { canAccess, ROLES, type Role } from '../src/lib/core/roles';
import { MODULES } from '../src/lib/modules/registry';
import { MODUL_LAMA } from '../src/lib/modules/modul-lama';
import { bolehBukaBerkas } from '../src/lib/core/akses-berkas';

const OPS: Role[] = ROLES.filter((r) => r !== 'pengawas');
const hdr = (r: string) => ({ headers: { cookie: `dev_role=${r}` } });

test.describe('modul Ops per peran (halaman)', () => {
  for (const peran of OPS) {
    test(peran, async ({ request }) => {
      for (const m of MODULES) {
        // Buku baru: modul lama dialihkan ke menu Keuangan (diuji di keuangan.spec).
        if (process.env.E2E_BUKU_BARU !== '' && MODUL_LAMA.includes(m.id)) continue;
        const res = await request.get(`/ops/m/${m.id}`, hdr(peran));
        expect(res.status(), `${peran} ${m.id}`).toBe(200);
        const ditolak = (await res.text()).includes('Tidak punya akses');
        expect(ditolak, `${peran} ${m.id}`).toBe(!canAccess(peran, m.id));
      }
    });
  }
});

test.describe('API sensitif per peran', () => {
  test('berkas Drive: hanya peran berhak', async ({ request }) => {
    for (const peran of OPS) {
      const res = await request.get('/api/ops/berkas/abcdefghijklmnop', hdr(peran));
      expect(res.status() === 403, `${peran}`).toBe(!bolehBukaBerkas(peran));
    }
  });

  test('master penghuni: ditolak untuk Sales dan Marketing, terbuka untuk Admin Finance', async ({ request }) => {
    for (const peran of ['sales', 'marketing']) {
      expect((await request.get('/api/ops/master/tenants', hdr(peran))).status(), peran).toBe(403);
    }
    expect((await request.get('/api/ops/master/tenants', hdr('admin'))).status()).toBe(200);
    expect((await request.get('/api/ops/master/rooms', hdr('sales'))).status()).toBe(200);
  });

  test('upload: jenis salah peran ditolak sebelum menyentuh Drive', async ({ request }) => {
    const res = await request.post('/api/ops/upload', {
      ...hdr('marketing'),
      multipart: { kind: 'kontrak', file: { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x') } }
    });
    expect(res.status()).toBe(403);
  });

  test('submit modul tanpa hak ditolak', async ({ request }) => {
    const res = await request.post('/api/ops/submit/penghuni-baru', { ...hdr('sales'), data: { requestId: 'e2e-1', values: {} } });
    expect(res.status()).toBe(403);
  });
});

test('health memeriksa DB dan Redis', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, db: true, redis: true });
});

test('cron butuh rahasia', async ({ request }) => {
  for (const p of ['backup', 'laporan-bulanan', 'pengingat-tagihan']) {
    expect((await request.get(`/api/cron/${p}`)).status(), p).toBe(401);
  }
});

test('Teman Rara mati: halaman dan API terkait 404', async ({ request }) => {
  for (const p of ['/ops/admin/pengumuman', '/ops/admin/akun-penghuni', '/ops/admin/wifi']) {
    // Halaman di-stream (loading.tsx), jadi status bisa 200; isi halaman 404 yang diperiksa.
    expect(await (await request.get(p, hdr('owner'))).text(), p).toContain('Halaman tidak ditemukan');
  }
  for (const p of ['pendaftaran', 'pengaduan', 'pengajuan', 'verifikasi-bukti', 'admin/akun-penghuni', 'admin/pengumuman']) {
    expect((await request.get(`/api/ops/${p}`, hdr('owner'))).status(), p).toBe(404);
  }
});
