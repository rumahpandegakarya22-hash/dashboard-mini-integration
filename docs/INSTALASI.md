# Panduan instalasi untuk pembeli

Untuk satu usaha kost. Perkiraan waktu: 2–3 jam. Anda membuat akun layanan sendiri; tidak ada kunci milik penjual yang dipakai.

## 1. Akun yang dibutuhkan

| Layanan | Untuk apa | Wajib |
|---|---|---|
| GitHub + Vercel | kode dan hosting | ya |
| Clerk | login | ya |
| Turso | database utama (libSQL) | ya |
| Upstash Redis | kunci proses, anti-ganda, batas laju | ya |
| Google (Drive, OAuth) | berkas KTP, bukti bayar, arsip PDF, backup | ya |
| Brevo | email invoice dan laporan | tidak |
| Telegram bot | pengingat tagihan ke admin | tidak |

## 2. Siapkan layanan

1. **Clerk:** buat aplikasi, aktifkan login username/email + password. Salin Publishable Key dan Secret Key. Tambahkan webhook `https://DOMAIN/api/webhooks/clerk` untuk event `user.created`; salin Signing Secret.
2. **Turso:** `turso db create nama-kost`, lalu `turso db tokens create nama-kost`. Salin URL dan token.
3. **Upstash:** buat database Redis, salin REST URL dan token. Pakai database sendiri, jangan dibagi dengan aplikasi lain.
4. **Google Drive:** buat OAuth Client (tipe Desktop) di Google Cloud, aktifkan Drive API. Isi `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`, lalu jalankan `npx tsx scripts/gmail-token.ts` untuk mendapat `GOOGLE_REFRESH_TOKEN`. Buat folder Drive untuk tiap jenis berkas dan isi semua `DRIVE_FOLDER_*` dengan ID folder (termasuk `DRIVE_FOLDER_BACKUP`).
5. **Kunci acak:** `CRON_SECRET` dan `TOTP_STEPUP_SECRET` (masing-masing minimal 32 karakter), dan `BACKUP_KEY` (`openssl rand -hex 32`). **Simpan `BACKUP_KEY` di tempat terpisah dari Vercel**; tanpanya backup tidak bisa dibuka.

## 3. Isi variabel lingkungan

Salin `env.template` menjadi `.env.local` dan isi semuanya. Bagian **Identitas usaha** menentukan nama, alamat, kontak, dan awalan ID (mis. `XYZ` menghasilkan `XYZ-2701-001`). **Awalan tidak boleh diubah setelah ada data.** Isi `NEXT_PUBLIC_TEMAN_RARA=1` hanya bila Anda juga memakai aplikasi penghuni Teman Rara.

Di Vercel, masukkan variabel yang sama (Project > Settings > Environment Variables).

## 4. Siapkan database

```powershell
npx tsx scripts/setup-pembeli.ts --awalan XYZ --kamar 20           # rencana, tidak menulis
npx tsx scripts/setup-pembeli.ts --awalan XYZ --kamar 20 --commit  # menerapkan
npx tsx scripts/seed-settings.ts --commit
```

Perintah pertama membuat tabel, trigger, bagan akun, aturan pelanggaran, dan kamar kosong bernomor 1 sampai N. Migrasi berikutnya: `npm run migrate -- --commit`.

## 5. Akun Owner pertama

1. Buka `/sign-up` dan daftar.
2. `npx tsx scripts/bootstrap-owner.ts <username>`.
3. Masuk. 2FA (Google Authenticator) opsional, diaktifkan sendiri di halaman Akun. Untuk mewajibkannya bagi Owner, Admin, dan Finance: `WAJIB_2FA` di `src/lib/core/auth.ts`.

## 6. Isi data usaha

Admin > Kamar: tipe, lantai, harga. Admin > Rekening: rekening pembayaran. Ganti `public/logo-kost.png` dengan logo Anda (dipakai di invoice dan laporan).

## 7. Deploy dan cek

1. Hubungkan repo ke Vercel dan deploy. `vercel.json` sudah memuat jadwal cron (laporan bulanan, pengingat tagihan, backup).
2. Buka `https://DOMAIN/api/health`: harus `{"ok":true,"db":true,"redis":true}`.
3. Picu backup pertama: `curl -H "Authorization: Bearer $CRON_SECRET" https://DOMAIN/api/cron/backup`. Cek ada file `.sql.gz.enc` di folder Drive backup.
4. **Latih pemulihan sekali:** unduh file backup, lalu `BACKUP_KEY=... npx tsx scripts/pulihkan-backup.ts file.enc hasil.sql` dan muat ke database kosong.

## 8. Menjalankan tes

```powershell
npm test            # tes unit
npm run test:e2e    # tes Playwright per peran (butuh: npx playwright install chromium)
```

## Pemecahan masalah singkat

- Dashboard menampilkan banner "Data tidak lengkap": satu tabel gagal dibaca; lihat log Vercel dengan awalan `[turso]`.
- `/api/health` status 503: cek Turso atau Redis.
- Cron 401: `CRON_SECRET` di Vercel berbeda dari yang dipakai pemanggil.
