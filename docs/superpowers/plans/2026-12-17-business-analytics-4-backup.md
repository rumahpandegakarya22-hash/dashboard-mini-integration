# Business Analytics 4: Backup database BI

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Database BI ikut dicadangkan oleh cron backup mingguan yang sudah ada, supaya skenario, data manual, dan definisi KPI tidak hilang.

**Architecture:** Tidak ada mekanisme baru. `src/app/api/cron/backup/route.ts` sudah membuat dump SQL terenkripsi per database ke Google Drive; BI menjadi satu target lagi dalam daftar `TARGET`, dengan nama berkas `bi.sql.gz.enc`.

**Tech Stack:** TypeScript, `src/lib/backup/dump.ts` dan `enkripsi.ts`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-17-business-analytics-design.md` (bagian ETL, butir backup). **Prasyarat:** rencana 1 selesai (`dbUjiBi`, skema BI).

## Global Constraints

- Tidak menambah cron baru; memakai jadwal backup yang ada. Refresh data BI tetap hanya lewat tombol.
- Tidak mengubah perilaku backup untuk database `utama` dan `inventory`.
- Variabel env BI yang dipakai: `BI_TURSO_DATABASE_URL`, `BI_TURSO_AUTH_TOKEN`. Bila kosong, target BI dilewati seperti target lain yang tidak terkonfigurasi.
- Komit hanya ke branch `feat/bi`; tanpa push, deploy, atau pemicuan cron produksi.

## Review Focus

1. Dump BI yang dipulihkan ke database kosong menghasilkan jumlah baris yang sama di setiap tabel, termasuk `skenario` dan `skenario_hasil`.
2. Berkas lama bernama `bi*` tidak salah dikenali sebagai berkas target lain (dan sebaliknya) saat mencari berkas untuk ditimpa.
3. Target BI tanpa env tidak membuat cron gagal.

---

### Task 1: Tambahkan BI ke cron backup

**Files:**
- Modify: `src/app/api/cron/backup/route.ts` (tambah satu entri `TARGET`: `{ nama: 'bi', url: process.env.BI_TURSO_DATABASE_URL, token: process.env.BI_TURSO_AUTH_TOKEN }`)
- Create: `src/lib/backup/bi.test.ts`
- Modify: `docs/CATATAN-TEKNIS.md` (bagian backup: BI ikut, cara memulihkan)

**Interfaces:**
- Consumes: `dumpSql(client, nama): Promise<{ sql: string; tabel: number; baris: number }>`, `dbUjiBi()`, `migrasiBi`.
- Produces: berkas Drive `bi.sql.gz.enc` (ditimpa tiap kali, versi lama lewat "Kelola versi" Drive, perilaku yang sama dengan target lain).

- [ ] **Step 1: Write the failing test** `src/lib/backup/bi.test.ts` (`dbUjiBi`, lalu database kosong kedua dari `createClient({ url: 'file:...' })`): isi `skenario` (2 baris), `skenario_hasil` (2 baris), `peristiwa_harga` (1 baris), `kpi_definition` (1 baris); `dumpSql(db, 'bi')` lalu `executeMultiple(sql)` ke database kosong; jumlah baris tiap tabel BI sama persis di kedua database; `baris` dari hasil dump sama dengan jumlah total baris. Tes kedua: pola pencarian berkas lama untuk nama `bi` (`new RegExp('^bi(-\\d{4}-\\d{2}-\\d{2})?\\.sql\\.gz\\.enc$')`) cocok dengan `bi.sql.gz.enc` dan tidak cocok dengan `utama.sql.gz.enc` maupun `inventory.sql.gz.enc`.
- [ ] **Step 2:** `npx tsx --test src/lib/backup/bi.test.ts`. Expected: FAIL bila `dumpSql` tidak menangani skema BI (atau PASS pada tes pola, FAIL pada pemulihan). Bila kedua tes langsung lulus tanpa perubahan kode, catat itu dan lanjut ke Step 3 karena yang tersisa hanya entri `TARGET`.
- [ ] **Step 3:** Tambahkan entri `TARGET`; bila `dumpSql` gagal pada tabel BI, perbaiki `dump.ts` secara minimal (mis. urutan tabel dengan kunci asing) dan tambahkan tes regresi untuknya di `dump.test.ts`.
- [ ] **Step 4:** `npx tsx --test src/lib/backup/*.test.ts` lalu `npm run typecheck`. Expected: PASS, tes backup lama tetap hijau.
- [ ] **Step 5:** Commit `feat(backup): sertakan database BI`.

---

## Langkah produksi (menunggu perintah owner)

1. Pastikan `BI_TURSO_DATABASE_URL` dan `BI_TURSO_AUTH_TOKEN` terisi di Vercel (dari rencana 1).
2. Setelah deploy, backup mingguan berikutnya otomatis memuat BI; untuk uji lebih awal, owner memicu `GET /api/cron/backup` dengan `CRON_SECRET`. Agen tidak memicunya.
3. Latih pemulihan sekali: ambil `bi.sql.gz.enc` dari Drive, dekripsi dengan `BACKUP_KEY`, pulihkan ke berkas SQLite lokal, bandingkan jumlah baris.
