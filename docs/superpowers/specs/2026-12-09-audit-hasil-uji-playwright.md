# Hasil Uji E2E, Beban, dan Keamanan Dinamis — 2026-12-09

## Lingkungan (aman, tanpa produksi)

| Komponen | Isi |
|---|---|
| App | `next dev -p 3100` (Next 16.2.10, Turbopack), `DEV_BYPASS_AUTH=1` (peran Owner saja) |
| DB | File SQLite lokal, dipulihkan dari `backups/kost-tiga-dara-20261128-232028.sql` (62 tabel) + migrasi `042_kri.sql`, `042_masukan_anonim.sql` → 66 tabel; 29 penghuni aktif, 30 kamar, 650 baris jurnal |
| Redis | Mock HTTP lokal (`:8788`) meniru perintah Upstash yang dipakai (SET NX EX, GET, INCR, EXPIRE, DEL, pipeline) |
| Telegram/Google/Brevo | Tidak diset; tidak ada panggilan keluar |
| Browser | Playwright MCP gagal (browser `chrome-for-testing` belum terpasang). Diganti `playwright-core` + Microsoft Edge bawaan, headless. Skrip di folder scratch sesi |

Batasan: peran selain Owner dan alur Clerk/2FA asli tidak teruji (bypass dev); build produksi tidak bisa menyala tanpa kunci publik Clerk (semua route 500 termasuk `/api/health`). Angka beban = **mode dev**, DB lokal.

## 1. Tes otomatis yang sudah ada

| Perintah | Hasil |
|---|---|
| `npx tsx --test "src/**/*.test.ts"` | 540 tes, **540 lulus**, 0 gagal, 13 dtk |
| `npx tsc --noEmit` | Tidak ada galat di `src/` (galat tambahan hanya di `.next/dev/types/validator.ts`, artefak server dev) |
| `npx next build` (Clerk keyless, env lokal) | Berhasil, 0 galat |
| `npm audit --omit=dev` | 17 kerentanan: 2 kritis (`next`, `cross-spawn`), 9 tinggi |

## 2. Skenario E2E (Edge, mobile 390×844 dan desktop 1366×800)

| Skenario | Mobile | Desktop | Catatan |
|---|---|---|---|
| `/ops` beranda | 200, 3,5 dtk, tanpa scroll horizontal | 200, 2,1 dtk | Kartu Tagihan: 5 terlambat/4 jatuh tempo/1 pengingat; kartu Risiko Perawatan tampil |
| `/dashboard` Owner | 200, 2,8 dtk | 200, 2,2 dtk | Tanpa `<h1>`; 3 peringatan lewat batas tampil; kartu KPI Rp0 untuk periode berjalan (data uji berhenti November) |
| `/ops/admin/risiko-perawatan` | 200 | 200 | h1 "Risiko Perawatan" |
| `/ops/admin/users` | 200 | 200 | h1 "Kelola User" |
| `/inventory` | 200 | 200 | 1 tombol tanpa nama aksesibel; DB inventori tidak diset → 500 pada sub-sumber (di luar cakupan) |

Pemeriksaan a11y otomatis: 0 gambar tanpa `alt`; 0 input tanpa label; target sentuh < 36 px: 1–6 elemen per halaman mobile (Dashboard 6, Inventory 2). Konsol: 4 galat CSP (`@import` Google Fonts diblokir oleh CSP sendiri), 1 sumber 404, 1 sumber 500 (inventori).

## 3. Beban (Node, `fetch`, 8 dtk per skenario, dev mode)

| Endpoint | Konkurensi | rps | p50 | p95 | Status |
|---|---|---|---|---|---|
| `/api/dashboard/sheets` | 5 | 35,6 | 89 ms | 265 ms | 119×200, 166×429 (batas 120/mnt bekerja) |
| `/api/dashboard/db` | 5 | 23,4 | 98 ms | 389 ms | 119×200, 68×429 |
| `/ops` (SSR) | 5 | 4,4 | 1,17 dtk | 1,66 dtk | 100% 200 |
| `/dashboard` (SSR) | 5 | 3,1 | 1,29 dtk | 3,6 dtk | 100% 200 |
| `/api/ops/master/tenants` | 5 | 28,0 | 97 ms | 583 ms | 100% 200, **tanpa batas** |
| `/ops` (SSR) | 25 | 9,4 | 2,9 dtk | 3,2 dtk | 100% 200 |
| `/dashboard` (SSR) | 25 | 6,3 | 4,9 dtk | 4,9 dtk | 100% 200 |
| `/api/ops/master/tenants` | 25 | 62,5 | 394 ms | 667 ms | 100% 200, tanpa batas |

Pembacaan: tidak ada galat atau kebocoran memori yang tampak; halaman SSR Dashboard adalah titik paling berat (membaca 15 tabel penuh per render, lihat `source.ts:67-91`). Untuk 5–10 pengguna bersamaan di skala 30 kamar masih nyaman; untuk puluhan pengguna atau banyak properti perlu agregasi SQL + cache bersama. Angka produksi (Vercel + Turso jarak jauh) **belum terukur**.

## 4. Uji keamanan dinamis

| Uji | Hasil |
|---|---|
| Cron tanpa header Authorization | 401 |
| Cron dengan Bearer salah | 401 |
| Rate limit preview pembayaran (30/60 dtk) | 40 permintaan → 30×400 (validasi) lalu 10×429 |
| Rate limit dashboard (120/60 dtk per user) | Setelah 120 → 429 |
| Master `tenants` | Terbuka untuk peran login mana pun, tanpa batas laju (S3) |
| Cookie/ header keamanan (kode `csp.ts`) | Nonce per request; tidak diuji di produksi (build prod butuh kunci Clerk) |

Tidak teruji: webhook Clerk dengan tanda tangan benar, 2FA TOTP nyata, tolak akses per peran lewat UI.

## 5. Temuan dari uji

1. **Mock/harness:** `rateLimitOk` melempar `res.map is not a function` bila Redis mengembalikan format non-pipeline. Itu masalah mock saya, bukan produk. Dicatat agar tidak disalahartikan.
2. CSP memblokir font Google (`theme-inventory.css:14`, `dashboard-font.css:24`) → Minor (S8).
3. Dashboard tanpa `<h1>` → Minor.
4. Mode keyless Clerk memunculkan widget "Configure your application" di semua halaman bila kunci publik tidak ada.
5. `/api/health` ikut 500 saat Clerk tak terkonfigurasi (gerbang `clerkMiddleware` membungkus semua route, termasuk yang publik).

## 6. Yang belum diuji dan cara menutupnya

- E2E per peran: rencana Fase 3 membuat dua akun uji di instance Clerk **development** terpisah, atau menambah mode peran di bypass dev (`DEV_BYPASS_ROLE`) lewat PR kecil.
- Beban produksi: jalankan k6/autocannon terhadap deployment staging dengan DB staging.
- Alur transaksi (penghuni baru → pembayaran → checkout) di DB lokal: skenario Playwright ditulis di Fase 3.
