# Audit Menyeluruh Web App Kost — Kesiapan Dijual

Tanggal: 2026-12-09 · Repo: `E:\dashboard-mini-integration-main` · Commit dasar: `08c342e` (main)
Status: **laporan audit. Tidak ada kode produk yang diubah.**
Pendamping: rencana perbaikan → `docs/superpowers/plans/2026-12-09-rencana-perbaikan-audit.md`; hasil uji → `docs/superpowers/specs/2026-12-09-audit-hasil-uji-playwright.md`.

## 0. Ringkasan untuk pemilik

App ini solid untuk **dipakai sendiri** (540 tes lulus, tsc bersih, SQL berparameter, auth berlapis, rate limit, audit log). Untuk **dijual**, ada tiga penghalang besar dan satu hal mendesak:

| # | Temuan | Tingkat |
|---|---|---|
| 1 | **Next.js 16.2.10 punya advisori kritis** (RCE di Image Optimization / `next/og`, bypass Proxy di Turbopack, SSRF, DoS Server Actions). Perbaikan: naik ke ≥ 16.5.1 (bukan major). | **Critical** |
| 2 | **Database tidak bisa dibuat ulang dari repo.** 24 dari 48 file migrasi gagal di DB kosong; `000_existing_snapshot.sql` bukan DDL tabel. Pembeli tidak bisa instalasi. | **Critical** (untuk dijual) |
| 3 | **Single-tenant dan terikat ke ekosistem Anda**: nama "Tiga Dara", 30 kamar Properti A, awalan `KTD-` di trigger DB, 16 tabel `tr_*` milik aplikasi penghuni Teman Rara, Upstash Redis dipakai bersama "dashboard internal lain", 1 spreadsheet + Apps Script invoice, Telegram 1 chat. Tidak ada kolom `properti_id` di mana pun. | **Critical** (untuk dijual) |
| 4 | Proxy kebuka ke semua peran: `/api/ops/berkas/[fileId]` (KTP/dokumen penghuni) dan `/api/ops/master/tenants` (nama + HP) bisa dibaca peran apa pun yang login, termasuk Sales/Marketing. | Important |
| 5 | Dashboard menelan error DB lalu menampilkan angka 0 tanpa peringatan (`source.ts:84-93`). Angka keuangan bisa salah diam-diam. | Important |
| 6 | 2FA tidak wajib, bahkan untuk Owner. Backup hanya manual. Tidak ada CI, lint, atau tes E2E. | Important |

Keputusan besar yang harus Anda ambil sebelum rencana perbaikan jalan (lihat bagian 12): **model jual** (lisensi kode per pembeli vs SaaS multi-tenant) dan **target pembeli** (pemilik kost mandiri, operator banyak properti, atau software house).

## 1. Cara audit dan batasannya

- Peta arsitektur: graphify (AST) atas `src/` → 484 file kode, 2.587 node, 8.227 edge, 98 komunitas. Node paling sentral: `turso()` (245 edge), `getSessionUser()` (137), `writeAudit()` (54), `canAccess()` (28), `requireDashboardAuth()` (27). Artefak di `graphify-out/` (di-gitignore).
- Pembacaan kode manual untuk auth, routes, cron, migrasi, UI.
- Uji dinamis: server lokal dengan **DB file lokal** (dipulihkan dari `backups/kost-tiga-dara-20261128-232028.sql`, lalu migrasi 042) dan **mock Redis lokal**. Tidak menyentuh Turso/Redis/Telegram/Google produksi.
- Skill: `ponytail`, `caveman`, `superpowers:brainstorming`, `graphify`, `vibe-security`, `ui-ux-pro-max` terpakai. **Tidak tersedia sebagai skill/MCP tersendiri:** Motion.dev, shadcn/ui, Tailwind Expert. Padanan terdekat yang dipakai: pemeriksaan `framer-motion`/`prefers-reduced-motion` secara manual, checklist stack `shadcn`/`html-tailwind` dari `ui-ux-pro-max`.
- Playwright MCP gagal jalan (browser `chrome-for-testing` tidak terpasang). Diganti paket `playwright-core` di folder scratch dengan Microsoft Edge bawaan Windows. Hasil sama jenisnya.
- **Tidak bisa diuji:** akses per peran lewat UI (bypass dev hanya memberi Owner), alur login Clerk/2FA nyata, build produksi dengan Clerk (butuh kunci publik; tanpa itu semua route 500 termasuk `/api/health`). Peran diaudit lewat pembacaan kode.
- Laporan lama `LAPORAN-KEAMANAN-WEB-APP.md` (Juli 2026) memakai arsitektur lama (`server/server.js`, Mini App terpisah). Temuan H1, M2, M3, M4-nya **sudah tertutup** di kode sekarang (`master/[type]/route.ts:8-9`, `pembayaran-sewa-preview.ts:61-62`, `penghuni-baru.ts:94-100`, `preview/[moduleId]/route.ts:14`). Laporan itu perlu diarsipkan atau ditulis ulang.

## 2. Arsitektur dan kualitas kode

Gambaran: satu Next.js 16 (App Router), tiga permukaan (`/dashboard`, `/ops`, `/inventory`) + auth bersama, Clerk + TOTP kustom, Turso (libSQL), Upstash Redis (lock, idempotensi, rate limit), Google Drive (dokumen), Brevo (email), Telegram (pengingat), Puppeteer/Chromium (PDF).

**Baik**
- Lapisan jelas: `app/ → components/ → lib/dashboard|modules → lib/core → config/` (README bagian Struktur).
- Handler modul terdaftar di `registry.ts` dengan `MODULE_ACCESS` (`roles.ts:48-75`); SQL memakai parameter. Identifier dinamis (`TIER_COLUMNS`, `EDITABLE_COLS`, nama tabel) semuanya dari daftar tetap (`admin/kamar/route.ts:105-113`, `admin/penghuni/route.ts:127-147`, `source.ts:67-68`).
- 76 berkas tes, 540 tes lulus (`npx tsx --test "src/**/*.test.ts"`, 13 detik). `tsc --noEmit` tanpa galat di `src/`.

**Temuan**
- **[Important] Tes tidak terpasang sebagai satu perintah.** `package.json` hanya punya 6 skrip `test:*`; ± 40 berkas tes (mis. `roles.test.ts`, `validate.test.ts`, `jurnal.test.ts`, `invoice/template-void.test.ts`) tidak masuk skrip mana pun. Belum ada `npm test`. Fix: satu skrip `"test": "tsx --test \"src/**/*.test.ts\""`.
- **[Important] Tidak ada CI, lint, atau pre-commit.** Tidak ada `.github/`, tidak ada konfigurasi ESLint. 140 pemakaian `any`/`@ts-ignore`, 102 `console.log/error` di `src/`.
- **[Important] Berkas raksasa yang rapuh diubah:** `modules/registry.ts` (1.280 baris), `modules/edit.ts` (860), `dashboard/views/hydrate.ts` (710), `RiwayatPembayaranPanel.tsx` (693), `inventory/opname/page.tsx` (682). Ini risiko utama bila developer baru mengambil alih.
- **[Minor] CSS tebal dan gaya inline:** 4.243 baris CSS tema (`theme-dashboard.css` 1.551, `theme-ops.css` 1.455), 472 `style={{}}`. Tailwind terpasang tapi hanya dipakai sebagian (`tailwind.config.ts`, 3 file CSS), jadi ada dua sistem gaya.
- **[Minor] Folder akar berantakan untuk produk:** `Revisi*.md/txt`, `plan 011126.md`, `Mini App 11_8.md`, `Mini App Improvement.txt`, dua `LAPORAN-*.md`. Memuat konteks bisnis internal. Pindahkan ke luar repo sebelum serah-terima.
- **[Minor] Tidak ada `LICENSE`** dan tidak ada berkas `.env.example` yang ter-commit (`.gitignore:` menyebut `.env.example` berisi nilai asli, jadi sengaja dikecualikan). Pembeli tidak punya daftar variabel wajib.

## 3. Keamanan

Pedoman `vibe-security`: rahasia, kontrol akses, validasi server, auth, rate limit, header, data penyewa.

**Sudah benar (bukti)**
- Rahasia hanya di env server; tidak ada `NEXT_PUBLIC_*` rahasia. `.env.local` di `.gitignore`. Backup/`graphify-out`/`SETUP/` di-gitignore.
- Gerbang berlapis: `proxy.ts:19-47` (sesi), layout route group (status/peran/2FA), `getSessionUser()` per route (`auth.ts:275-278`, mengembalikan `null` jika `needsTotp`).
- Cookie 2FA ditandatangani jose HS256 dan terikat `sessionId` (`auth.ts:150-180`), `httpOnly`, `secure` di produksi.
- Webhook Clerk diverifikasi svix; cron memakai `timingSafeEqual` terhadap `CRON_SECRET` dan fail-closed bila secret kosong (`laporan-bulanan/cron.ts:30-36`). Terbukti: tanpa/ salah header → 401.
- CSP bernonce per request tanpa `unsafe-inline` di script produksi (`csp.ts:30-47`), `frame-ancestors 'none'`, `object-src 'none'`. Header `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (`csp.ts:51-56`).
- Rate limit Redis di upload (20/5 mnt), preview (30/mnt, terbukti: 30×400 lalu 10×429), submit, berkas, TOTP, dashboard (120/mnt per user).
- Bypass dev hanya aktif jika `NODE_ENV=development` + `DEV_BYPASS_AUTH=1` + bukan Vercel/CI (`dev-bypass.ts:5-12`), punya tes.
- Upload memeriksa MIME, magic byte JPEG/PNG/PDF, ukuran 2 MB, nama dibersihkan (`upload/route.ts:62-85`).
- Pembayaran: harga sewa dan DP dari DB, bukan input; diskon > subtotal ditolak (`pembayaran-sewa-preview.ts:61-62`); pita harga disepakati 0,5×–2× (`penghuni-baru.ts:94-100`).
- Tidak ada `dangerouslySetInnerHTML`. Template PDF memakai `esc()` (41 edge di graf).

**Temuan**

| ID | Tingkat | Temuan | Bukti | Dampak | Perbaikan |
|---|---|---|---|---|---|
| S1 | **Critical** | Next 16.2.10 rentan: RCE Image Optimization (AVIF/SVG), RCE `next/og`, bypass Proxy (Turbopack, `<16.2.11`), SSRF Server Actions & rewrites, DoS Server Actions, cache poisoning, dan lainnya. `npm audit` total **17 kerentanan (2 kritis, 9 tinggi)**. | `package.json` `"next": "16.2.10"`; `npm audit --omit=dev` | Gerbang auth ada di `proxy.ts`; bypass Proxy melemahkan lapisan pertama. App tidak memakai `next/image` atau `next/og` (grep kosong), jadi RCE gambar tidak terjangkau langsung, tetapi advisori lain berlaku. | `npm i next@16.5.1` lalu build, tes, `npm audit`. Perbarui `puppeteer-core`, `zod` (`zod` 3→4 itu major, uji dulu), `cross-spawn`, `ws`, `postcss`. |
| S2 | Important | **Berkas Drive dapat dibuka peran apa pun yang login.** Route tidak mengecek peran maupun hubungan berkas dengan penghuni; akses = apa pun yang bisa dibaca service account. Hanya MIME terbatas dan rate limit. | `api/ops/berkas/[fileId]/route.ts:20-26,36-45` | Marketing/Sales yang tahu/ mendapat `fileId` (ID muncul di API penghuni) bisa melihat scan KTP dan bukti pembayaran. Pelanggaran prinsip data minimal (UU PDP). | Wajibkan `canAccess` per jenis dokumen atau cek `fileId` ada di tabel dokumen yang boleh dibaca peran itu. |
| S3 | Important | **Master `tenants`/`penghuni-aktif` terbuka bagi semua peran** (nama + No. HP). Dashboard sudah menyaring PII per peran, Ops tidak. | `api/ops/master/[type]/route.ts:8-9`, `lib/master.ts:145-175` | Peran Sales/Marketing menarik seluruh daftar penghuni dan nomor HP lewat satu GET (diuji: 200, 62 rps tanpa batas). | Tambah peta peran per `type`; rate limit. |
| S4 | Important | **Upload tidak membatasi `kind` per peran.** Peran apa pun bisa mengunggah ke folder `penghuni`, `kontrak`, `pembayaran-*`. | `upload/route.ts:22-45,49-52` | Pengotoran folder dokumen resmi; bukan eksekusi kode (tipe dibatasi). | `MODULE_ACCESS`-style: peta `kind → peran`. |
| S5 | Important | **2FA opsional, termasuk Owner.** Step-up hanya diminta bila `totpEnabled`. | `auth.ts:233` (`totpEnrolled`), `getSessionUser` mengizinkan jika belum enroll | Akun Owner dengan kata sandi bocor tidak punya lapis kedua. | Paksa enroll untuk `owner`/`admin_finance` (redirect ke setup). |
| S6 | Important | Backup **manual** (`scripts/backup-turso.ts`), tidak terjadwal, tidak dienkripsi, berisi data penghuni; folder `backups/` ada di mesin dev. | `scripts/backup-turso.ts:1-15`, `ls backups` (9 dump, 5,4 MB) | Kehilangan data bila Turso bermasalah; kebocoran PII bila folder ikut diserahkan ke pembeli. | Cron backup terenkripsi ke penyimpanan terpisah; kebijakan retensi; **bersihkan folder sebelum serah-terima**. |
| S7 | Important | **Rahasia nyata ada di folder kerja** (`.env.local`: Turso token, Clerk secret, Redis, `LANDING_SSO_SECRET`). `.gitignore` menyebut `.env.example` berisi kredensial asli. | `.gitignore` (blok `.env.example`), isi kunci `.env.local` (nama saja yang dibaca) | Kode dijual = rahasia ikut bila folder disalin. | Rotasi semua kunci saat serah-terima; buat `.env.example` bersih. |
| S8 | Minor | Aturan CSP bertentangan dengan CSS: `@import` Google Fonts diblokir CSP (`style-src 'self'`). Konsol: 4 galat CSP. Font gagal dimuat. | `styles/theme-inventory.css:14`, `styles/dashboard-font.css:24`, `csp.ts:36` | Font jatuh ke fallback; jika CSP dilonggarkan, bocor IP pengguna ke Google. | Host font lokal (`next/font`). |
| S9 | Minor | Secret TOTP disimpan di `privateMetadata` Clerk tanpa enkripsi tambahan; cookie step-up 12 jam, tidak bisa dicabut dari sisi server. | `auth.ts:138-176` | Risiko rendah; bergantung keamanan Clerk. | Catat di dokumentasi; pertimbangkan masa berlaku lebih pendek. |
| S10 | Minor | `audit_log` menyimpan `old_data`/`new_data` JSON (bisa memuat PII) tanpa retensi. | `core/audit.ts:20-40` | Data pribadi menumpuk tanpa batas. | Redaksi PII, kebijakan retensi. |
| S11 | Minor | `rateLimitOk` melempar error bila Redis mati → endpoint 500 (fail-closed, aman tapi mematikan fitur). `redis.ts:3-6` membuat klien dengan `!` (error tak jelas bila env kosong). | `core/redis.ts:3-6,35-40` | Satu ketergantungan menjatuhkan semua penyimpanan data. | Pesan error eksplisit; mode degradasi. |

## 4. Akses per peran (owner, admin_finance, operasional, sales, marketing, pengawas)

Catatan: peran di kode adalah `owner, pengawas, admin_finance, operasional, sales, marketing` (`roles.ts:3`). Brief menyebut "admin"; di kode namanya `admin_finance`, plus `marketing` dan `pengawas`.

- **Baik:** matriks modul `MODULE_ACCESS` jelas dan dicek di preview/submit/autofill (`preview/[moduleId]/route.ts:20-22`). Rute admin memakai `ALLOWED`/`boleh`/`bolehKelolaRekening` (aset-tetap, laporan-keuangan, riwayat-pembayaran, rekening, laporan-bulanan). Owner-only untuk kelola user.
- **Dua namespace peran** (`role` Dashboard vs `miniappRole` Ops) bisa berbeda per akun; fallback silang `normalizeRole(m.miniappRole) ?? normalizeRole(m.role)` (`auth.ts:99-103,119-122`). Nyaman, tetapi menyulitkan audit "siapa boleh apa". **[Minor]** Buat satu halaman matriks akses di dokumentasi.
- **Celah:** S2, S3, S4 di atas (route yang hanya mengecek "sudah login").
- **Tidak terverifikasi dinamis** (lihat bagian 1): perilaku nyata per peran. Skrip `scripts/access-matrix-check.ts` ada tetapi membaca `.env.local` (Turso aktif), jadi **tidak dijalankan**. Rencana: jalankan dengan DB lokal.

## 5. Integritas data dan skema Turso

- **[Critical untuk dijual] Skema tidak dapat direproduksi.** `db/schema/000_existing_snapshot.sql:1-6` mengaku "dokumentasi saja… JANGAN dijalankan"; isinya 24 `CREATE TABLE`/3 trigger yang merujuk tabel yang tidak dibuat (`booking`, `kamar`, `coa`, `payment`, dst.). Uji: menerapkan 48 file berurutan pada DB kosong → **24 gagal** ("no such table: kamar/booking/coa/active_tenant…"). Satu-satunya sumber skema utuh adalah dump produksi (62 tabel; setelah migrasi 042 jadi 66).
- **Integritas data (DB hasil pulih):** `PRAGMA foreign_key_check` kosong; tidak ada booking tanpa kamar; tidak ada dua penghuni aktif satu kamar; `foreign_keys=1`.
- **Trigger DB memuat logika bisnis** (`trg_booking_checkin_ins` membuat `id_penghuni` berformat `KTD-YYMM-NNN`, mengisi `occupancy_history` dan `active_tenant`). Bagus untuk konsistensi, tetapi tersembunyi dari kode dan memakai awalan `KTD-` yang tidak bisa dikonfigurasi. Status booking harus persis `'Check-in'` (huruf kecil `i`), sehingga handler menormalkan ejaan (`penghuni-baru.ts:52-58`).
- **Uang** disimpan `INTEGER` (rupiah utuh): bagus, tidak ada float.
- **Kolom tanggal `TEXT`** (`typeof=text`): konsisten tetapi tanpa `CHECK` format.
- **[Important] Dua database terpisah** (`TURSO_DATABASE_URL` dan `INVENTORY_DATABASE_URL`) tanpa transaksi lintas keduanya; skema inventori tidak ada di repo sama sekali (`grep` tidak menemukan DDL-nya).
- **[Important] Sebagian data masih di Google Sheets:** pencatatan pembayaran sewa menulis ke spreadsheet `1Ms7So6J…` (`config/spreadsheets.ts:16`) dan invoice dibuat Apps Script (`docs/apps-script/*.gs`). Pembeli harus membuat ulang Sheet + Apps Script.
- **[Important] Migrasi bernomor ganda:** `002_*`, `004_*`, `005_*`, `031_*`, `042_*` masing-masing dua berkas; tidak ada tabel `schema_migrations`, jadi tidak ada cara tahu migrasi mana yang sudah jalan. `apply-schema.ts` menjalankan satu berkas manual.
- **[Minor] Enam tabel tanpa indeks** selain PK (`aset_tetap, content, income_non_rent, leads, logbook_divisi, promotion`). Wajar di skala sekarang.
- **[Important] Error DB ditelan jadi nol.** `readAllTables` mengembalikan `[]` jika satu tabel gagal dibaca dan hanya `console.warn` (`dashboard/source.ts:84-93`). Dashboard lalu menampilkan angka 0 seolah benar. Untuk laporan keuangan ini berbahaya. Fix: tandai tabel gagal dan tampilkan banner "data tidak lengkap".

## 6. Keandalan cron dan pengingat

- `vercel.json`: `laporan-bulanan` `0 1 1-3 * *` (UTC = 08.00 WIB, tanggal 1-3, idempoten lewat `laporanSudahAda` dan penanda email `laporan_email_terkirim_<kode>`), `pengingat-tagihan` `0 1 * * *`.
- **Baik:** laporan yang gagal tidak menghentikan yang lain; HTTP 500 saat ada yang gagal agar Vercel mencatat; pengingat tagihan dan KRI diproses terpisah (`kri/cron.ts`). Zona waktu dihitung WIB eksplisit (`format-tanggal.ts:72-75`).
- **Baik:** pengingat tagihan **idempoten** lewat tabel `tagihan_pengingat_log` (PK penghuni+jatuh tempo+tahap, `039_pengingat_tagihan.sql:3-9`); klaim dilepas bila pengiriman gagal supaya run berikutnya mencoba lagi (`pengingat/telegram.ts:46-60`). Panggilan ganda Vercel + n8n aman. Belum diuji dinamis karena Telegram tidak boleh dipanggil.
- **[Important] `maxDuration = 300`** untuk 14 laporan + email dengan komentar sendiri: "Bila paket Vercel membatasi 60 detik, pecah… (belum diimplementasikan)" (`cron/laporan-bulanan/route.ts:10-12`). Jika paket Vercel membatasi 60 detik, cron bisa terpotong di tengah jalan.
- **[Minor] Satu `TELEGRAM_CHAT_ID`** global; tidak ada penerima per properti/pengelola. Tidak ada pemantauan "cron tidak jalan" (tidak ada heartbeat).
- **[Minor] Data pribadi pemilik tertanam di migrasi:** `db/schema/039_pengingat_tagihan.sql:11-12` menyeed rekening bank, nomor, dan nama pemilik. Hapus sebelum dijual (nilai awal kosong, diisi lewat Pengaturan).
- **[Minor]** `/api/health` hanya mengembalikan `ok` tanpa memeriksa DB/Redis, jadi pemantauan uptime tidak menangkap kegagalan dependensi.

## 7. Performa dan beban

Detail di dokumen hasil uji. Ringkas (mode dev, DB lokal, jadi angka halaman pesimistis, angka DB optimistis):

- `/dashboard` (SSR): 25 permintaan serentak → p50 **4,9 dtk**, 6 rps. `/ops`: p50 2,9 dtk, 9 rps. Dev server lebih lambat dari produksi; angka produksi belum terukur (butuh kunci Clerk).
- `dashboard/sheets|db`: batas 120/mnt per user bekerja (429 setelah 120).
- **[Important] Setiap render dashboard membaca semua tabel (`SELECT *` × 15 tabel)** (`source.ts:67-68,82-86`). Cache memori 10 dtk per instance serverless (`source.ts:55`) nyaris tidak efektif di Vercel. Dengan Turso jarak jauh (±100 ms/kueri, komentar `source.ts:80-81`), beban naik linear terhadap jumlah baris. Aman di 30 kamar; **tidak skalabel ke banyak properti/tahun data**. Fix bertahap: agregasi di SQL, cache bersama di Redis.
- **[Minor]** Chromium + Puppeteer untuk PDF di serverless: berat dan rawan (komentar di `next.config.mjs` mencatat dua kali gagal deploy).

## 8. UI/UX, responsif, aksesibilitas

Diuji dengan Edge headless pada 390×844 dan 1366×800 untuk `/ops`, `/dashboard`, `/ops/admin/risiko-perawatan`, `/ops/admin/users`, `/inventory` (tangkapan layar di folder scratch).

- **Baik:** tidak ada scroll horizontal di 10 kombinasi; viewport meta benar (`layout.tsx:27-30`), `lang="id"`; semua input berlabel/ber-placeholder; tidak ada gambar tanpa `alt`; `prefers-reduced-motion` dihormati di 8 tempat; kartu dashboard mobile terbaca; navigasi bawah di Ops.
- **[Important] Fokus keyboard:** 12 aturan `outline: none` vs 19 `focus-visible`. Perlu pemeriksaan menyeluruh agar tidak ada elemen interaktif tanpa indikator fokus.
- **[Minor] `/dashboard` tidak punya `<h1>`** (halaman lain punya). Penting untuk pembaca layar.
- **[Minor] Target sentuh kecil:** Dashboard mobile 6 elemen < 36 px; desktop 30; Inventory mobile 1 tombol tanpa nama aksesibel.
- **[Minor] Font:** lihat S8 (font eksternal diblokir CSP, memicu fallback).
- **[Minor] Widget "Configure your application" Clerk** muncul karena mode keyless di lingkungan uji (tidak ada kunci publik). Bukan bug produk, tetapi buktikan di staging bahwa kunci publik terpasang.
- **Desain:** dua bahasa visual disengaja (Dashboard gelap "Liquid Glass", Ops krem/crimson). Untuk produk dijual, siapkan token warna/logo per pembeli (sekarang di tiga CSS besar).
- **Animasi:** `framer-motion` di 30 file; tidak ada Motion.dev. shadcn/ui tidak dipakai (komponen kustom di `components/ui`). Tidak perlu migrasi untuk dijual.

## 9. Dokumentasi dan panduan

- **Baik:** `docs/PANDUAN-PEMAKAIAN.md` (1.111 baris), panduan per peran di `docs/panduan-alur/`, `README.md`, `CUTOVER.md`, `MIGRASI.md` (1.067 baris), `SOW-DRAFT.md`.
- **[Important] Tidak ada panduan instalasi untuk pihak luar:** daftar **50 variabel env** (`process.env.*`) tersebar; tidak ada satu tabel; `SETUP/` (konteks bisnis) di-gitignore dan tidak ada di repo.
- **[Important] Panduan tidak mencakup operasional:** pemulihan backup, rotasi rahasia, penambahan pengguna pertama (hanya `bootstrap-owner.ts` di README), eskalasi insiden.
- **[Minor]** README menyebut skrip paritas (`golden-check`, `contract-check`) untuk migrasi yang sudah selesai; membingungkan pembeli.

## 10. Kesiapan komersial

| Area | Kondisi | Tingkat |
|---|---|---|
| Multi-tenant / multi-properti | Tidak ada. Tak ada `properti_id`; 30 kamar; `KTD-` di trigger; nama merek di `AppShell.tsx:101,132`, `layout.tsx:21`, `laporan-keuangan/route.ts:39`, `totp/setup/route.ts:16` (41 berkas menyebut merek). Properti B sama sekali belum ada di model data. | Critical |
| Konfigurasi per properti | `app_config` ada (`007_app_config.sql`) dan dipakai untuk email laporan/rekening, tetapi nama, logo, jumlah kamar, folder Drive (±17 env), spreadsheet, chat Telegram masih env/kode. | Important |
| Ketergantungan ekosistem | Tabel `tr_*` (16) milik **Teman Rara** (aplikasi penghuni) dibagi lewat DB; `TEMAN_RARA_BASE_URL`; `lib/teman-rara*.ts`; Upstash "dipakai bersama dashboard internal lain" (`redis.ts:11-13`); Turso "bersama Dashboard Figma" (`turso.ts:1`). Pembeli tanpa Teman Rara kehilangan pendaftaran, pengaduan, checkout online. | Critical |
| Instalasi/onboarding | Tidak bisa dari nol (bagian 5). Setup memerlukan akun Clerk, Turso, Upstash, Google Cloud (Sheets+Drive+Service Account), Brevo, Telegram, Vercel, Apps Script. | Critical |
| Lisensi | Tidak ada `LICENSE`, tidak ada EULA/SLA. Dependensi memakai lisensi umum; belum ada inventaris lisensi. | Important |
| Data pribadi (UU PDP No. 27/2022) | Menyimpan KTP/identitas, kontak darurat, nomor HP, bukti bayar. Tidak ditemukan di kode: catatan persetujuan pemrosesan dari penyewa (selain `tr_kontrak_persetujuan` untuk kontrak), kebijakan retensi/penghapusan, ekspor data subjek, atau pencatatan akses ke berkas sensitif. Folder Drive memakai service account tanpa kontrol per peran (S2). | Important |
| Backup/pemulihan | Manual (S6). | Important |
| Monitoring | Tidak ada Sentry/log terpusat/alert; `/api/health` dangkal; 102 `console.*`. | Important |
| Biaya layanan pihak ketiga | Clerk MFA bawaan berbayar → TOTP kustom dibuat sendiri (alasan sah, tetapi jadi kode keamanan yang dipelihara). Vercel Cron butuh paket sesuai. | Minor |

## 11. Utang teknis (ringkas, berurut)

1. Skema Turso tidak ada di repo (5) → blok instalasi.
2. Merek, `KTD-`, 30 kamar tertanam (10).
3. Berkas > 600 baris tanpa tes UI (2).
4. Tanpa CI/lint/E2E; skrip tes terpecah (2).
5. Pembacaan semua tabel per render (7); error DB ditelan (5).
6. Sheets + Apps Script untuk pembayaran sewa (5).
7. Migrasi tanpa pelacak versi, nomor ganda (5).
8. Dua sistem gaya (Tailwind vs CSS tema) (2).
9. Dokumen raksasa bersejarah (`MIGRASI.md`) dan berkas catatan di akar repo (2, 9).

## 12. Keputusan yang butuh Anda (belum diputuskan sendiri)

1. **Model jual — DIPUTUSKAN 2026-12-09: lisensi per pembeli (single-tenant).** Pilihan awal: (a) Lisensi kode + instalasi per pembeli (single-tenant, tiap pembeli punya Clerk/Turso/Vercel sendiri). (b) SaaS multi-tenant yang Anda operasikan. Dampaknya sangat besar: (a) butuh skema reproducible, konfigurasi merek, panduan instalasi; (b) butuh `tenant_id` di setiap tabel, isolasi data, tagihan, dukungan, kepatuhan PDP sebagai pengendali/prosesor. Rekomendasi sementara: **mulai (a)**, karena (b) menulis ulang hampir seluruh lapisan data.
2. **Target pembeli — DIPUTUSKAN: pengusaha kost operator mandiri.** Menentukan apakah Teman Rara ikut dijual atau diganti.
3. **Teman Rara.** Dijual bersama, dibuat opsional (fitur online penghuni dimatikan), atau dipisahkan lewat antarmuka?
4. **Dukungan pasca-jual — diputuskan di akhir.**
5. **Pembersihan data — DISETUJUI dan dikerjakan:** dump, data dummy, catatan bisnis dikeluarkan dari repo; `.env.local` tetap di mesin Anda (tidak pernah ter-commit), rotasi kunci saat serah-terima.

Rencana perbaikan disusun agar fase 0 dan 1 berlaku apa pun jawabannya.
