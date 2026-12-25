import { defineConfig } from '@playwright/test';
import path from 'node:path';

const PORT = 3100;
const env = {
  TURSO_DATABASE_URL: `file:${path.join(process.cwd(), 'e2e/.tmp/uji.db').split(path.sep).join('/')}`,
  UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:8788',
  UPSTASH_REDIS_REST_TOKEN: 'x',
  DEV_BYPASS_AUTH: '1',
  CRON_SECRET: 'e2e-cron',
  // E2E_BUKU_BARU= (kosong) untuk memeriksa jalur buku lama.
  BUKU_BARU: process.env.E2E_BUKU_BARU ?? '1',
  TOTP_STEPUP_SECRET: 'e2e-secret-e2e-secret-e2e-secret',
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_TEMAN_RARA: '',
  NEXT_PUBLIC_NAMA_KOST: 'Kost Uji',
  NEXT_PUBLIC_AWALAN_ID: 'UJI',
  // Berkas disimpan di folder lokal, bukan R2.
  BERKAS_DIR: path.join(process.cwd(), 'e2e/.tmp/berkas'),
  INVENTORY_DATABASE_URL: `file:${path.join(process.cwd(), 'e2e/.tmp/inv.db').split(path.sep).join('/')}`,
  BI_TURSO_DATABASE_URL: `file:${path.join(process.cwd(), 'e2e/.tmp/bi.db').split(path.sep).join('/')}`,
  BI_TURSO_AUTH_TOKEN: '',
  BI_SALT: 'e2e-garam',
  // Kosongkan layanan luar supaya uji tidak pernah menyentuh produksi walau .env.local ada.
  ...Object.fromEntries(
    ['INVENTORY_AUTH_TOKEN', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'BREVO_API_KEY', 'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'TEMAN_RARA_BASE_URL', 'LANDING_ADMIN_URL', 'LANDING_SSO_SECRET', 'DRIVE_FOLDER_BACKUP', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'].map((k) => [k, ''])
  )
};

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.E2E_CHANNEL || undefined,
    // Tanpa dua cookie ini Clerk mengalihkan setiap halaman ke server-nya (handshake dev), yang tidak ada saat memakai
    // kunci tiruan di CI. Dengan cookie ini Clerk menganggap "belum login" dan DEV_BYPASS_AUTH yang berlaku.
    storageState: {
      cookies: ['__clerk_db_jwt=e2e', '__client_uat=0'].map((c) => {
        const [name, value] = c.split('=');
        return { name, value, domain: 'localhost', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' as const };
      }),
      origins: []
    }
  },
  webServer: [
    { command: 'node e2e/redis-mock.mjs', port: 8788, reuseExistingServer: true },
    {
      command: `npx tsx e2e/siapkan-db.ts && npx next dev -p ${PORT}`,
      port: PORT,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      env: { ...env, NODE_ENV: 'development', CI: '' } as Record<string, string>
    }
  ]
});
