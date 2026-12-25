# Perjanjian Kontrak Sewa Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Dikerjakan langsung di sesi ini.

**Goal:** Admin mengunduh PDF perjanjian sewa dari data booking.

**Spec:** `docs/superpowers/specs/2026-12-25-perjanjian-sewa-design.md`

## Global Constraints
- NIK, alamat KTP, data wali: tidak ditulis ke database atau log.
- Nomor `ADM/PSK/TD/NNN/YYYY`, per tahun, tetap untuk booking yang sama.
- Wali bila umur < 18 pada tanggal mulai, dari `booking.tanggal_lahir`.
- Tidak ada field nama ibu kandung.

## Review Focus
- Ulang tahun ke-18 tepat di tanggal mulai; lahir 29 Februari.
- Isian berisi karakter HTML harus di-escape.
- Booking tanpa tanggal lahir ditolak.
- Booking tanpa data Teman Rara tetap bisa diproses.
- Migrasi 010 belum dijalankan di produksi.

### Task 1: Data lahir
- `db/migrasi/010_data_lahir.sql`: `tempat_lahir`, `tanggal_lahir` di `booking` dan `occupancy_history`.
- `registry.ts`, `penghuni-baru.ts`, `edit.ts`: field `tempatLahir`, `tanggalLahir`.
- `src/lib/data-lahir.ts`: `salinDataLahir(db, noBooking)` ke `occupancy_history` dan `active_tenant.tanggal_lahir`; dipanggil dari `checkin.ts` dan `edit.ts`.
- `privasi/penghuni.ts`: kedua kolom dikosongkan saat anonimisasi.

### Task 2: Template, nomor, API
- `src/lib/perjanjian/template.ts`: `umur(lahir, pada): number`, `perluWali(lahir, mulai): boolean`, `htmlPerjanjian(d: DataPerjanjian): string`.
- `src/lib/perjanjian/nomor.ts`: `nomorPerjanjian(db, noBooking, tahun): Promise<string>`.
- Test: `src/lib/perjanjian/perjanjian.test.ts`.
- `htmlKePdf(html, opsi?)`: tambah footer paraf + nomor halaman.
- `api/ops/admin/perjanjian/route.ts`: GET daftar, GET `?booking=` isian awal, POST PDF.

### Task 3: Halaman
- `/ops/admin/perjanjian` + `PerjanjianPanel.tsx`, menu di `module-icons.tsx`.

### Task 4: Uji
- `e2e/perjanjian.spec.ts`; `npm run typecheck`; cek tampilan di browser dengan database lokal.
