# Panduan operasional

Untuk Owner / admin teknis. Semua perintah dijalankan dari folder proyek dengan `.env.local` yang benar.

## Pemantauan harian (otomatis)

| Cron (Vercel) | Fungsi |
|---|---|
| `/api/cron/backup` Sabtu 19:00 UTC (Minggu 02.00 WIB) | dump terenkripsi ke Drive, satu berkas per database, ditimpa |
| `/api/cron/pantau` 20:30 UTC | retensi data, cek backup < 8 hari, kabar ke Telegram bila ada masalah |
| `/api/cron/pengingat-tagihan` | pengingat tagihan ke Telegram |
| `/api/cron/laporan-bulanan` | laporan keuangan bulanan |

Cek cepat: `GET /api/health` harus `{"ok":true,"db":true,"redis":true}`. Pantau dari luar dengan layanan uptime gratis (mis. UptimeRobot) pada alamat itu. Pesan "Backup terakhir ... jam lalu" di Telegram berarti backup berhenti: cek log Vercel cron `backup`, `DRIVE_FOLDER_BACKUP`, dan token Google.

## Memulihkan backup

1. Unduh file `utama-YYYY-MM-DD.sql.gz.enc` terbaru dari folder Drive backup.
2. `BACKUP_KEY=<kunci 64 hex> npx tsx scripts/pulihkan-backup.ts file.enc hasil.sql`
3. Buat database Turso baru: `turso db create nama-kost-pulih`, lalu muat: `turso db shell nama-kost-pulih < hasil.sql`.
4. Arahkan `TURSO_DATABASE_URL` dan `TURSO_AUTH_TOKEN` di Vercel ke database baru, deploy ulang.
5. Cek `/api/health` dan buka dashboard. Data setelah backup terakhir hilang (maksimal 7 hari). Versi sebelumnya ada di "Kelola versi" di Drive, sekitar 30 hari.

**Latih langkah ini minimal sekali per setengah tahun.** Backup yang belum pernah dipulihkan belum terbukti.

## Memutar kunci

Ganti nilai di Vercel (dan `.env.local`), lalu deploy ulang. Setelah rotasi, cabut kunci lama di layanannya.

| Kunci | Cara |
|---|---|
| `CLERK_SECRET_KEY`, webhook secret | dashboard Clerk > API Keys / Webhooks |
| `TURSO_AUTH_TOKEN` | `turso db tokens create <db>`, lalu cabut token lama |
| `UPSTASH_REDIS_REST_TOKEN` | konsol Upstash > Reset password |
| `GOOGLE_REFRESH_TOKEN` | cabut akses di akun Google, jalankan `scripts/gmail-token.ts` |
| `BREVO_API_KEY`, `TELEGRAM_BOT_TOKEN` | buat baru di layanannya |
| `CRON_SECRET`, `TOTP_STEPUP_SECRET` | acak baru >= 32 karakter; semua pengguna 2FA perlu login ulang |
| `BACKUP_KEY` | **jangan ganti begitu saja**: backup lama hanya bisa dibuka dengan kunci lamanya. Simpan kunci lama berdampingan dengan tanggal pakainya |

Saat serah-terima ke pembeli, semua kunci di atas harus dibuat baru oleh pembeli (lihat `docs/INSTALASI.md`).

## Menambah dan mencabut pengguna

1. Calon staf mendaftar di `/sign-up`. Statusnya `pending`.
2. Owner menyetujui dan menentukan peran di halaman admin pengguna.
3. 2FA opsional. Untuk mewajibkannya bagi Owner, Admin, dan Finance: `WAJIB_2FA` di `src/lib/core/auth.ts`.
4. Staf keluar: ubah statusnya jadi nonaktif di halaman yang sama dan hapus akunnya di Clerk bila perlu.

Peran: owner, pengawas, admin_finance, operasional, sales, marketing. Matriks akses ada di `src/config/dashboard-access.ts` dan `src/lib/core/auth.ts`.

## Migrasi skema

```powershell
npm run migrate                # lihat yang akan diterapkan
npm run migrate -- --commit    # terapkan
```

Tambah perubahan skema sebagai berkas baru `db/migrasi/NNN_nama.sql` (urut nomor), jangan ubah berkas lama.

## Insiden

1. **Tenangkan**: bila ada dugaan kunci bocor, putar kunci terkait lebih dulu (tabel di atas).
2. **Batasi**: bila akun staf dicuri, nonaktifkan akunnya dan akhiri sesinya di Clerk.
3. **Selidiki**: `audit_log` (perubahan data), `log_akses_berkas` (siapa membuka KTP/bukti), log Vercel.
4. **Pulihkan**: dari backup bila data rusak (bagian atas).
5. **Beri tahu**: bila data pribadi penghuni terdampak, ikuti `docs/DATA-PRIBADI.md` bagian kebocoran.
6. **Catat**: waktu, penyebab, tindakan, perbaikan pencegahan.

## Tes sebelum rilis

```powershell
npx tsc --noEmit
npm test
npm run test:e2e
npm run cek:serah-terima   # hanya untuk paket yang diserahkan ke pembeli
```
