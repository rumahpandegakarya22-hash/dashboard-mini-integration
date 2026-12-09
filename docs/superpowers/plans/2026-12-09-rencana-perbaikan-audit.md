# Rencana Perbaikan Hasil Audit — Bertahap (MVP dulu)

Dasar: `docs/superpowers/specs/2026-12-09-audit-menyeluruh-design.md`. **Keputusan 2026-12-09: model jual = lisensi per pembeli (single-tenant, satu instalasi per pembeli). Jalur (b) SaaS tidak dikerjakan.** **Keputusan tambahan:** Teman Rara dijual terpisah (app ini harus jalan tanpanya); target pembeli = pengusaha kost operator mandiri; dukungan pasca-jual diputuskan di akhir. **Fase 0 selesai 2026-12-09** (Next 16.5.1, akses berkas/master/upload per peran, rekening dihapus dari migrasi 039 dan template draft, `npm test`). Pembersihan catatan usang, kode mati, skrip sekali-pakai, dump, dan `bcryptjs` juga selesai. **Fase 1–5 selesai 2026-12-09** (lihat riwayat git; sisa pekerjaan pemilik di bagian akhir pesan serah-terima: env merek di Vercel, `BACKUP_KEY`, ekspor skema inventory, rotasi kunci, uji login Clerk nyata). Ringkasan PDF (belum diperbarui): `docs/Catatan-Audit-Kesiapan-Jual.pdf`.

Aturan: fase 0–2 berlaku apa pun model jualnya. Fase 4–5 menunggu keputusan model jual (spec bagian 12).

## Fase 0 — Tambal mendesak — SELESAI 2026-12-09

| # | Tugas | File | Selesai bila |
|---|---|---|---|
| 0.1 | (selesai: Next 16.5.1, 17 → 6 kerentanan, 0 kritis; sisa: `zod` 3→4 major dan 5 moderat) Naik `next` ke ≥ 16.5.1; `npm audit` ulang; naikkan `cross-spawn`, `ws`, `postcss`, `nanoid`, `brace-expansion` yang tidak major | `package.json`, `package-lock.json` | `npm run build` hijau, `npx tsx --test "src/**/*.test.ts"` hijau, `npm audit --omit=dev` tanpa critical |
| 0.2 | Skrip `"test"` tunggal + `"verify": "tsc --noEmit && npm test"` | `package.json` | `npm run verify` jalan di satu perintah |
| 0.3 | `/api/ops/berkas/[fileId]`: batasi per peran (peta jenis dokumen → peran) | `api/ops/berkas/[fileId]/route.ts` | Tes: peran Sales/Marketing ditolak 403 untuk berkas penghuni |
| 0.4 | `/api/ops/master/[type]`: peta peran per tipe + `rateLimitOk` | `api/ops/master/[type]/route.ts`, `lib/master.ts` | Tes unit peta peran; Sales tidak bisa `tenants` |
| 0.5 | `/api/ops/upload`: peta `kind → peran` | `api/ops/upload/route.ts` | Tes unit |
| 0.6 | Hapus rekening bank pemilik dari migrasi 039 (ganti nilai kosong) | `db/schema/039_pengingat_tagihan.sql:11-12` | Tidak ada nomor rekening di repo (`git grep`) |

Uji: tes unit baru per tugas (TDD); Playwright ringan pada Fase 3.

## Fase 1 — Keandalan dan kejujuran data (± 2–3 hari)

| # | Tugas | Selesai bila |
|---|---|---|
| 1.1 | `readAllTables`: catat tabel gagal; dashboard menampilkan banner "data tidak lengkap" alih-alih nol (`dashboard/source.ts:84-93`) | Tes: tabel hilang → respons membawa `gagal: ['payment']` dan UI menampilkan peringatan |
| 1.2 | `/api/health` memeriksa DB + Redis (publik, tanpa detail) | Mengembalikan 503 bila DB tidak terjangkau |
| 1.3 | Wajibkan 2FA untuk `owner` dan `admin_finance` (redirect ke setup) | Tes `getAuthState` untuk owner tanpa TOTP → `needsTotp`/`enrollRequired` |
| 1.4 | Backup terjadwal terenkripsi (cron GitHub Actions atau Vercel Cron) ke penyimpanan terpisah + uji pulih | Skrip pulih terdokumentasi, satu kali latihan pulih di DB lokal |
| 1.5 | Font lokal (`next/font`) menggantikan `@import` Google; hapus galat CSP | Konsol bersih di semua halaman |
| 1.6 | Pecah cron laporan bulanan per kelompok (komentar `cron/laporan-bulanan/route.ts:10-12`) bila paket Vercel membatasi durasi | Tiap pemanggilan < 60 dtk |

## Fase 2 — Skema reproducible dan CI (± 3–5 hari) — **prasyarat dijual**

| # | Tugas | Selesai bila |
|---|---|---|
| 2.1 | Hasilkan `db/schema/baseline.sql` dari dump produksi terbaru: semua tabel, indeks, trigger (tanpa data) | `npx tsx scripts/buat-db-lokal.ts` membuat DB kosong 66 tabel tanpa galat |
| 2.2 | Tabel `schema_migrations` + pelari migrasi (`scripts/migrate.ts`) yang memberi nomor unik (selesaikan 002/004/005/031/042 ganda) | Menjalankan dua kali tidak mengubah apa pun |
| 2.3 | Seed minimal (kamar, COA, `app_config`) terpisah dari data nyata | Instalasi bersih bisa login Owner dan buka dashboard kosong |
| 2.4 | DDL DB Inventori ke repo (ambil dari dump `INVENTORY_DATABASE_URL`) | Idem 2.1 |
| 2.5 | GitHub Actions: `tsc`, tes, `npm audit --audit-level=high`, build | Cek hijau di PR |
| 2.6 | ESLint dasar (`next/core-web-vitals` + `no-explicit-any` sebagai peringatan) | Peringatan ≤ ambang, tidak memblokir |
| 2.7 | `.env.example` bersih + tabel variabel (50 var) di `docs/INSTALASI.md` | Orang luar bisa menyalakan lokal dari nol |

## Fase 3 — E2E Playwright (± 3 hari)

1. Paket `@playwright/test` sebagai devDependency; konfigurasi memakai DB lokal dari 2.1 dan mock Redis (`scripts/mock-redis.mjs` dipindahkan dari scratch).
2. Mode peran uji: `DEV_BYPASS_ROLE` (hanya aktif di syarat `bypassDevAktif`) agar tiap peran bisa diuji tanpa Clerk. Perubahan 6 baris di `auth.ts` + tes.
3. Skenario: (a) matriks akses per peran untuk modul dan API (acuan `MODULE_ACCESS`); (b) penghuni baru → pembayaran sewa → preview diskon invalid → checkout; (c) berkas dan master ditolak untuk peran salah; (d) mobile 390 px tanpa scroll horizontal; (e) lolos axe-core untuk halaman utama.
4. Beban: k6 terhadap staging.

Selesai bila: `npm run e2e` hijau lokal dan di CI.

## Fase 4 — Pengemasan sebagai produk — SELESAI 2026-12-09

Jalur **(a) lisensi + instalasi per pembeli** (rekomendasi):

1. `lib/config/merek.ts` / `app_config`: nama usaha, logo, awalan ID (`KTD-`), jumlah kamar, nama properti, kontak. Ganti 41 titik hard-code merek. Trigger DB: awalan dibaca dari tabel konfigurasi.
2. Teman Rara: putuskan (opsional/dipisah/ikut). Bila opsional: bendera fitur `FITUR_TEMAN_RARA`; sembunyikan panel pendaftaran/pengaduan/pengajuan.
3. Hilangkan ketergantungan Sheets + Apps Script untuk pembayaran sewa (pindahkan pencatatan ke Turso; invoice dibuat dari kode yang ada di `lib/invoice`).
4. Redis dan Turso khusus per pembeli (hapus komentar/ asumsi "dipakai bersama").
5. Skrip `scripts/setup-pembeli.ts`: buat DB, jalankan migrasi, buat Owner, set merek.
6. Paket serah-terima: pembersihan data (dump, dummy, `.env.local`, catatan bisnis di akar), `LICENSE`/EULA, inventaris lisensi dependensi, SLA dukungan.

Jalur **(b) SaaS multi-tenant** (hanya bila Anda memilihnya): tambah `tenant_id` pada semua tabel, filter wajib di lapisan `turso()` pembungkus, Clerk Organizations, tagihan langganan, kebijakan PDP sebagai prosesor. Perkiraan 3–6 bulan; tidak direkomendasikan sebagai langkah pertama.

## Fase 5 — Kepatuhan data pribadi dan operasi — SELESAI 2026-12-09

1. Peta data pribadi (tabel/kolom/Drive) dan dasar pemrosesan; kebijakan retensi (penghuni keluar > N tahun).
2. Fitur hapus/anonimkan penghuni, ekspor data subjek (CSV/PDF).
3. Log akses berkas sensitif (tabel `akses_berkas`: siapa, kapan, fileId).
4. Redaksi PII di `audit_log` (`old_data/new_data`), retensi 12–24 bulan.
5. Monitoring: Sentry (atau log terpusat), alert cron tak jalan (heartbeat), dashboard uptime.
6. Panduan operasional: pulih backup, rotasi rahasia, onboarding pengguna, insiden.

## Fase 6 — Penyempurnaan UI/UX (opsional, setelah 3)

- Fokus keyboard: audit 12 `outline: none`; pastikan `:focus-visible` di semua kontrol.
- `<h1>` di `/dashboard`; nama aksesibel tombol ikon Inventory; target sentuh ≥ 44 px di mobile.
- Token tema per pembeli (warna, logo) di satu berkas.
- Pecah `registry.ts`, `edit.ts`, `hydrate.ts` per modul bertahap saat menyentuhnya, bukan satu proyek besar.

## Urutan dan prioritas

`0 → 1 → 2 → 3` wajib sebelum calon pembeli melihat demo. `4` dan `5` sesudah keputusan model jual. `6` bertahap.

## Risiko

- Naik versi Next bisa mengubah perilaku `proxy.ts`/Clerk; uji login nyata di staging sebelum produksi.
- Baseline skema dari dump harus dicocokkan dengan Turso produksi (bandingkan `sqlite_master`) agar tidak ada selisih.
- Fase 4 menyentuh trigger DB; ubah hanya dengan migrasi + tes.
