# Kost — Dashboard & Mini App Operasional (terpadu)

Satu aplikasi Next.js 16 (App Router, TypeScript) yang melayani dua sisi:

| Prefix | Isi | Identitas visual |
|---|---|---|
| `/dashboard` | Dashboard analitik 5 role (owner, admin, marketing, operasional, sales) | dark "Liquid Glass", aksen mint, palet Owner crimson |
| `/ops` | Mini App Operasional — input harian staf (PWA, mobile-first) | warm-cream / crimson, light-first |
| `/login` `/sign-up` `/2fa` `/pending` | Layar auth bersama | mengikuti Ops |

Keduanya berbagi satu instance Clerk, satu database Turso, dan satu secret TOTP —
sehingga **satu login dan satu kali scan QR 2FA berlaku untuk keduanya**.


---

## Setup

Langkah lengkap ada di [`docs/INSTALASI.md`](docs/INSTALASI.md). Singkatnya: isi `.env.local` dari `env.template`, siapkan database dengan `scripts/setup-pembeli.ts`, lalu `npm run dev`.

---

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | server pengembangan |
| `npm run build` | build produksi |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | semua tes unit (`src/**/*.test.ts`) |
| `npx tsx scripts/access-matrix-check.ts` | matriks akses (dashboard/ops/keduanya/pending) |
| `npx tsx scripts/recompute-turso.ts [--commit]` | hitung ulang kolom formula ke Turso |
| `npx tsx scripts/seed-occupancy-history.ts [--commit]` | isi occupancy_history |

---

## Struktur

```
src/
├── proxy.ts              clerkMiddleware — gerbang sesi kasar
├── config/               spreadsheets, akses & navigasi dashboard, palet, kolom
├── styles/               globals + theme-ops + theme-dashboard (ter-scope [data-app])
├── app/
│   ├── (auth)/           login, sign-up, 2fa, pending
│   ├── (dashboard)/      /dashboard/** — gating role dashboard
│   ├── (ops)/            /ops/**       — gating role ops
│   └── api/              health, webhooks, totp, dashboard/*, ops/*
├── components/
│   ├── ui/ charts/       primitif bersama (Table, Pagination, StatCard, chart SVG)
│   ├── dashboard/        shell, overview per role, halaman data
│   └── (akar)            komponen Ops (AppShell, DynamicForm, …)
└── lib/
    ├── core/             auth, roles, turso, google, sheets, redis, totp, audit
    ├── dashboard/        compute, sheet-map, source, rls, views/
    └── modules/          registry & handler modul Ops
```

Arah dependensi satu arah: `app/` → `components/` → `lib/dashboard` \| `lib/modules`
→ `lib/core` → `config/`. `components/ui` & `components/charts` tidak boleh
mengimpor dari `lib/`.

---

## Keamanan

- **Auth** Clerk; server tidak pernah menyimpan atau melihat password.
- **2FA TOTP kustom** (`speakeasy`) di atas sesi Clerk — MFA bawaan Clerk berbayar.
  Secret di `privateMetadata`, cookie step-up `ktd_2fa` ditandatangani `jose`,
  terikat `sessionId` sehingga tidak bisa dipakai ulang di sesi lain.
- **Dua namespace otorisasi** di satu instance Clerk: `role`/`status` (Dashboard)
  dan `miniappRole`/`miniappStatus` (Ops). Sengaja terpisah — akses satu sisi
  tidak otomatis memberi akses sisi lain.
- **RLS di server**: tab & kolom PII disaring per role, diterapkan **baik** di
  Route Handler **maupun** di jalur render halaman.
- **CSP & header keamanan** di `next.config.mjs`.
- Rate limit lewat Upstash Redis.

---

## Catatan operasional

- Semua data ada di Turso (libSQL); Google Drive hanya untuk berkas (KTP, bukti bayar, foto) dan arsip PDF.
- Skema dan migrasi: `db/baseline.sql`, `db/migrasi/`, jalankan `npm run migrate -- --commit`. Pasang pembeli baru: `docs/INSTALASI.md`.
- Jurnal sewa dan invoice dibuat app sendiri (`src/lib/jurnal.ts`, `src/lib/invoice/`).
