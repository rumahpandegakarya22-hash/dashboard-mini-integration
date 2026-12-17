# Business Analytics 1: Pondasi, ETL Properti A, Pindah Kalkulator

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sub-app `/bi` (Owner saja) dengan database Turso BI terpisah, ETL manual dari database operasional Properti A, filter lokasi A/B/gabungan, dan Kalkulator Bisnis yang dipindah penuh ke sana.

**Architecture:** Database BI berbentuk data mart (dimensi + fakta + agregat) yang diisi ETL per langkah lewat tombol "Segarkan data"; hanya SELECT ke database operasional. Mesin hitung dan ETL adalah fungsi murni di `src/lib/bi/`, dites dengan database sementara berbasis berkas. Kalkulator pindah apa adanya, hanya penyimpanannya yang beralih ke tabel `skenario` di database BI.

**Tech Stack:** Next.js (App Router, route group), TypeScript, `@libsql/client`, `node:test` via `tsx --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-17-business-analytics-design.md`. Rencana lanjutan (terpisah, dikerjakan setelah rencana ini selesai): `2026-12-17-business-analytics-2-studi-kelayakan.md`, `2026-12-17-business-analytics-3-evaluasi.md`, `2026-12-17-business-analytics-4-backup.md`.

## Global Constraints

- Database BI = Turso **baru**, env `BI_TURSO_DATABASE_URL`, `BI_TURSO_AUTH_TOKEN`. Tidak ada tabel BI di database operasional.
- Akses `/bi` dan `/api/bi/*`: **Owner saja** (Pengawas dan role lain ditolak).
- **Tanpa cron.** Refresh hanya lewat tombol "Segarkan data".
- BI **hanya SELECT** dari database operasional. Satu-satunya perubahan di sana: migrasi `006_kamar_harga_log.sql` (disetujui owner).
- **Dilarang membaca** tabel warisan: `payment`, `jurnal_transaksi`, `coa`, `income_non_rent`.
- Setiap fakta punya `location_key`, `label` (`actual|forecast|scenario|target`), `sumber` (`etl|manual`). Tidak mencampur label.
- Tidak ada nama, nopol, atau kontak penghuni di database BI. Kunci penghuni = hash berkunci garam `BI_SALT`.
- Rumus Kalkulator Bisnis tidak diubah. Menu Analitik di Dashboard dan `lib/laporan-bulanan/builders/owner.ts` tidak disentuh.
- Komentar kode minimal; teks UI Bahasa Indonesia; komit hanya ke branch `feat/bi`, tanpa push dan tanpa deploy; migrasi tidak dijalankan ke Turso produksi oleh rencana ini.
- Deviasi dari spec (pilihan rencana): layout BI memakai `data-app="dashboard"` agar memakai token tema yang sudah dipakai komponen kalkulator, tanpa berkas CSS baru.

## Review Focus

1. Refresh dua kali berturut-turut tidak menggandakan baris di tabel mana pun (idempoten).
2. Kolom atau tabel sumber hilang karena refactor: langkah berhenti dengan catatan di `dq_check`, bukan menulis nol.
3. Properti B (rencana, tanpa sumber): halaman menampilkan "rencana", bukan angka 0 yang tampak seperti data.
4. Pengawas/Admin membuka `/bi` atau memanggil `/api/bi/*`: ditolak.
5. Tagihan void dan pembayaran yang dibalik tidak terhitung di pendapatan, piutang, dan collection rate.
6. Update harga massal per tipe kamar (banyak baris `kamar`) menjadi satu perubahan harga di riwayat.

---

## File Structure

| Berkas | Tanggung jawab |
|---|---|
| `db-bi/migrasi/001_meta.sql` … `005_seed.sql` | Skema dan seed database BI |
| `src/lib/bi/db.ts` | `biDb()`, `migrasiBi()` |
| `src/lib/bi/db-uji.ts` | Database uji (BI dan operasional) |
| `src/lib/bi/akses.ts`, `api-guard.ts` | Gerbang Owner untuk halaman dan API |
| `src/lib/bi/lokasi.ts` | Daftar lokasi, pilihan filter, kondisi SQL |
| `src/lib/bi/etl/sumber.ts`, `kontrak.ts` | Pemetaan sumber dan pemeriksaan kolom |
| `src/lib/bi/etl/jalankan.ts` | Daftar langkah, pencatatan `etl_run`/`dq_check` |
| `src/lib/bi/etl/dim.ts`, `harga.ts`, `fakta.ts`, `funnel.ts`, `agregat.ts` | Pemuat per domain |
| `src/lib/bi/status.ts` | Logika "data basi" |
| `src/lib/bi/kalkulator/*`, `src/components/bi/kalkulator/*` | Kalkulator hasil pindahan |
| `src/app/(bi)/layout.tsx`, `bi/page.tsx`, `bi/kalkulator/page.tsx` | Halaman |
| `src/app/api/bi/segarkan/route.ts`, `api/bi/kalkulator/route.ts` | API |
| `src/components/bi/BiShell.tsx`, `FilterLokasi.tsx`, `TombolSegarkan.tsx` | UI |
| `db/migrasi/006_kamar_harga_log.sql` | Log harga di database operasional |
| `scripts/migrate-bi.ts`, `scripts/salin-kalkulator-ke-bi.ts` | Skrip operasional |

---

### Task 1: Database BI, migrasi, seed

**Files:**
- Create: `db-bi/migrasi/001_meta.sql`, `002_dimensi.sql`, `003_fakta.sql`, `004_skenario.sql`, `005_seed.sql`
- Create: `src/lib/bi/db.ts`, `src/lib/bi/db-uji.ts`, `scripts/migrate-bi.ts`, `src/lib/bi/db.test.ts`
- Modify: `package.json` (skrip `migrate:bi`, `test:bi`: `tsx --test "src/lib/bi/**/*.test.ts"`), `.env.example` (tiga baris kosong: `BI_TURSO_DATABASE_URL=`, `BI_TURSO_AUTH_TOKEN=`, `BI_SALT=`; jangan isi nilai nyata; berkas ini diabaikan git dan tidak ikut komit, jadi ketiga nama env juga dicatat di `docs/CATATAN-TEKNIS.md` pada Task 11)

**Interfaces:**
- Produces: `biDb(): Client` (cache; galat jelas bila env kosong), `migrasiBi(db: Client, root = process.cwd()): Promise<string[]>` (tabel `schema_migrations`, folder `db-bi/migrasi`, urut nama, aman diulang), `dbUjiBi(): Promise<Client>` (berkas sementara + `migrasiBi`), `dbUjiOps(): Promise<Client>` (berkas sementara + `migrasi()` dari `src/lib/db/migrasi.ts`, jadi memuat baseline, `akt_*`, dan migrasi 006). Pola berkas sementara mengikuti `src/lib/kri/db-uji.ts`.

Skema (SQL portabel, tanpa fitur khusus SQLite; semua tabel fakta: `location_key INTEGER NOT NULL REFERENCES dim_location`, `label TEXT NOT NULL CHECK (label IN ('actual','forecast','scenario','target'))`, `sumber TEXT NOT NULL CHECK (sumber IN ('etl','manual'))`, `etl_run_id INTEGER`, `sumber_id INTEGER`, `ref TEXT`, `UNIQUE(sumber_id, ref)` bila sumber `etl`):
- 001 meta: `etl_source(id, nama, env_url, env_token, location_key, aktif)`, `etl_run(id, sumber_id, langkah, mulai, selesai, masuk, gagal, status CHECK in ('jalan','ok','gagal','berhenti'), pesan)`, `dq_check(id, etl_run_id, nama, lulus 0/1, detail)`, `kpi_definition(id, kode, nama, rumus, satuan, versi, berlaku_dari)`.
- 002 dimensi: `dim_date(date_key INTEGER PK yyyymmdd, date, day, week, month, quarter, year, is_weekend, is_holiday, periode_akademik)`, `dim_location(location_key PK, location_id UNIQUE, nama, area, industri, status CHECK in ('operasional','rencana'), start_operation_date)`, `dim_room(room_key PK, location_key, room_id, room_type, area_m2, facility_category, rentable_flag, valid_from, valid_to)`, `harga_kamar_riwayat(id, location_key, tipe_kamar, tier CHECK in ('1','2','3','6','9','12'), nominal, valid_from, valid_to, asal CHECK in ('log','snapshot','rekonstruksi_invoice','rekonstruksi_booking','manual'), keyakinan CHECK in ('tinggi','sedang','rendah'))`, `peristiwa_harga(id, location_key, tanggal, jenis, catatan)`, `dim_tenant(tenant_key PK, tenant_hash UNIQUE, customer_segment, acquisition_source, valid_from, valid_to)`, `dim_account(account_key PK, account_code UNIQUE, account_name, account_group, financial_statement_category, capex_opex)`.
- 003 fakta: `fact_occupancy(date_key, room_key, available_flag, occupied_flag)`, `fact_rentals(…, tenant_key, rental_start_date, rental_end_date, contracted_rent, discount, net_rent, rental_status)`, `fact_payments(…, tenant_key, room_key, payment_date_key, due_date_key, invoice_ref, payment_amount, payment_status)`, `fact_expenses(…, date_key, account_key, amount, capex_opex_flag)`, `fact_maintenance(…, report_date_key, completion_date_key, room_key, issue_category, repair_cost, resolution_hours, status)`, `fact_market` (kosong, kolom sesuai spec), `fact_funnel(…, tanggal, tahap CHECK in ('lead','survey','booking','batal','waiting'), tipe_kamar, budget, harga_berlaku, alasan_batal, sumber_lead)`, `agg_bulanan(location_key, bulan 'YYYY-MM', pendapatan, beban_opex, capex, noi, available_room_days, occupied_room_days, okupansi_pct, revpar, collection_rate, piutang, label, PRIMARY KEY(location_key, bulan))`. Fakta tidak memuat kolom nama/hp/nopol.
- 004 skenario: `skenario(id PK, template, location_key NULL, nama, input TEXT, versi, dibuat_oleh, diubah_oleh, dibuat_pada, diubah_pada, dihapus_pada, sumber_ref TEXT UNIQUE, label CHECK = 'scenario')`, `skenario_hasil(id, skenario_id, versi, hasil TEXT, dihitung_pada)`.
- 005 seed: `dim_location` (1 = `A`, "Kost Tiga Dara Putri UGM", industri `kost`, `operasional`; 2 = `B`, "Properti B (rencana)", `kost`, `rencana`), `etl_source` (1, "Operasional Properti A", `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, location_key 1, aktif 1).

- [ ] **Step 1: Write the failing test** `src/lib/bi/db.test.ts`: `migrasiBi menerapkan semua berkas dan aman diulang` (panggilan kedua mengembalikan `[]`); `seed lokasi: A operasional, B rencana`; `tabel fakta menolak label di luar daftar` (INSERT dengan `label='tebakan'` ditolak); `tidak ada kolom data pribadi` (PRAGMA table_info semua tabel; tidak ada nama kolom yang cocok `/^(nama|nama_penyewa|no_hp|nopol|email)$/` selain `dim_location.nama`, `etl_source.nama`, `dim_account.account_name`, `skenario.nama`, `kpi_definition.nama`); `biDb melempar galat bila BI_TURSO_DATABASE_URL kosong`.
- [ ] **Step 2:** Run `npx tsx --test src/lib/bi/db.test.ts`. Expected: FAIL (modul belum ada).
- [ ] **Step 3:** Tulis SQL 001–005 dan `db.ts`, `db-uji.ts`, `scripts/migrate-bi.ts` (dry-run default, `--commit` menerapkan; pola `scripts/migrate.ts`, membaca `BI_TURSO_*`).
- [ ] **Step 4:** Ulangi perintah Step 2. Expected: PASS.
- [ ] **Step 5:** `git switch -c feat/bi` (sekali, di awal rencana) lalu `git add db-bi src/lib/bi scripts package.json && git commit -m "feat(bi): database BI dan migrasi"`.

---

### Task 2: Gerbang Owner, filter lokasi, kerangka `/bi`

**Files:**
- Create: `src/lib/bi/akses.ts`, `src/lib/bi/api-guard.ts`, `src/lib/bi/lokasi.ts`, `src/app/(bi)/layout.tsx`, `src/app/(bi)/bi/page.tsx` (kerangka kosong dulu), `src/components/bi/BiShell.tsx`, `src/components/bi/FilterLokasi.tsx`
- Modify: `src/lib/core/roles.ts` (tambah `export const hanyaOwner = (role: string): boolean => role === 'owner'`; `src/lib/kalkulator/skema.ts` masih punya versinya sampai Task 10), `src/components/dashboard/DashboardShell.tsx` (tautan "Business Analytics" di blok "Aplikasi Lain", hanya `role === 'owner'`)
- Test: `src/lib/bi/akses.test.ts`, `src/lib/bi/lokasi.test.ts`

**Interfaces:**
- Produces: `guardBi(s: AuthState): true | Landing` (kombinasi `guardDashboard` + role owner; role lain → `'/dashboard'`); `requireBi(): Promise<{ ok: true; user: DashboardSessionUser } | { ok: false; res: NextResponse }>` (pakai pembantu di `src/lib/dashboard/api-guard.ts`, tanpa nama modul nav); `type Lokasi = { locationKey: number; locationId: string; nama: string; status: 'operasional' | 'rencana' }`; `ambilLokasi(db: Client): Promise<Lokasi[]>`; `type PilihanLokasi = { mode: 'semua' } | { mode: 'satu'; lokasi: Lokasi }`; `bacaPilihan(param: string | undefined, daftar: Lokasi[]): PilihanLokasi` (param = `location_id`; tidak dikenal atau kosong → `semua`); `kondisiLokasi(p: PilihanLokasi, kolom = 'location_key'): { sql: string; args: number[] }` (`semua` → `1=1`).

- [ ] **Step 1: Write the failing tests.** `akses.test.ts`: owner → `true`; admin → `'/dashboard'`; belum login → `'/login'`; `needsTotp` → `'/2fa'`; tanpa `dashboardUser` → `'/pending'`. `lokasi.test.ts`: `bacaPilihan('B', daftar)` → `satu` B; `bacaPilihan('zzz', daftar)` dan `undefined` → `semua`; `kondisiLokasi(semua)` → `{sql:'1=1', args:[]}`; `kondisiLokasi(satu A)` → `{sql:'location_key = ?', args:[1]}`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/akses.test.ts src/lib/bi/lokasi.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi sesuai Interfaces. `layout.tsx`: pola `(inventory)/layout.tsx` (ambil `getAuthState()`, `guardBi`, redirect) dengan pembungkus `<div data-app="dashboard">`. `BiShell`: header (judul "Business Analytics", tautan Ringkasan `/bi`, Kalkulator `/bi/kalkulator`, kembali `/dashboard`) dan `FilterLokasi` (A, B, Gabungan; menulis `?lokasi=`).
- [ ] **Step 4:** Ulangi Step 2, lalu `npm run typecheck`. Expected: PASS, tanpa galat tipe.
- [ ] **Step 5:** Commit `feat(bi): gerbang owner, filter lokasi, kerangka`.

---

### Task 3: Log perubahan harga di database operasional

**Files:**
- Create: `db/migrasi/006_kamar_harga_log.sql`, `src/lib/bi/etl/harga-log.test.ts`
- Cek: `src/lib/db/migrasi.test.ts` (sesuaikan bila memeriksa daftar berkas migrasi)

**Interfaces:**
- Produces: tabel `kamar_harga_log(id INTEGER PK AUTOINCREMENT, no_kamar INTEGER NOT NULL, tipe_kamar TEXT, tier TEXT NOT NULL CHECK (tier IN ('1','2','3','6','9','12')), harga_lama INTEGER, harga_baru INTEGER, diubah_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`. Pemetaan kolom: `harga_bulan`→`'1'`, `harga_2bulan`→`'2'`, `harga_3bulan`→`'3'`, `harga_6bulan`→`'6'`, `harga_9bulan`→`'9'`, `harga_tahun`→`'12'`.

- [ ] **Step 1: Write the failing test** (pakai `dbUjiOps`; sisipkan 3 kamar tipe `Standar` harga 1.500.000): `UPDATE kamar SET harga_bulan=1600000 WHERE tipe_kamar='Standar'` menghasilkan 3 baris log tier `'1'` (lama 1.500.000, baru 1.600.000); update dengan nilai sama tidak menambah baris; `UPDATE kamar SET status='Terisi'` tidak menambah baris; mengubah dua kolom sekaligus menghasilkan satu baris per tier yang berubah; `UPDATE kamar_harga_log` dan `DELETE FROM kamar_harga_log` ditolak (trigger `RAISE(ABORT, ...)`).
- [ ] **Step 2:** `npx tsx --test src/lib/bi/etl/harga-log.test.ts`. Expected: FAIL (tabel tidak ada).
- [ ] **Step 3:** Tulis migrasi: tabel + satu trigger `AFTER UPDATE OF <enam kolom> ON kamar` berisi enam `INSERT ... SELECT ... WHERE OLD.<kolom> IS NOT NEW.<kolom>` + dua trigger penolak ubah/hapus log.
- [ ] **Step 4:** Ulangi Step 2, lalu `npx tsx --test src/lib/db/migrasi.test.ts`. Expected: PASS keduanya.
- [ ] **Step 5:** Commit `feat(db): log perubahan harga kamar`. **Jangan** jalankan `npm run migrate -- --commit` ke produksi (lihat bagian akhir).

---

### Task 4: Inti ETL: kontrak sumber, langkah, pencatatan

**Files:**
- Create: `src/lib/bi/etl/sumber.ts`, `kontrak.ts`, `jalankan.ts`, `src/lib/bi/etl/inti.test.ts`

**Interfaces:**
- Produces:
  - `KONTRAK: Record<string, string[]>`: tabel sumber → kolom yang dibaca ETL. Isi dari `db/baseline.sql` dan `db/migrasi/*.sql`, hanya kolom yang dibaca (tabel: `kamar`, `occupancy_history`, `booking`, `invoice_sewa`, `invoice_dp`, `akt_akun`, `akt_transaksi`, `akt_jurnal`, `akt_tagihan`, `akt_alokasi`, `akt_jadwal_cicilan`, `leads`, `survey`, `waiting_list`, `maintenance_cm`, `maintenance_pm`, `kamar_maintenance`, `kamar_harga_log`, dan view `akt_tagihan_saldo`).
  - `TABEL_WARISAN = ['payment','jurnal_transaksi','coa','income_non_rent'] as const`.
  - `periksaKontrak(src: Client, kontrak: Record<string,string[]>): Promise<Record<string, string[]>>` → kolom hilang per tabel (tabel hilang = semua kolomnya); `{}` berarti lolos.
  - `type KonteksEtl = { src: Client; bi: Client; sumberId: number; locationKey: number; hariIni: string; runId: number }`; `type Langkah = { id: string; judul: string; tabel: string[]; jalan(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> }`; `LANGKAH: Langkah[]` urutan `dim, harga, okupansi, sewa, keuangan, maintenance, funnel, agregat` (pemuat diisi Task 5–8; sebelum itu `jalan` mengembalikan `{masuk:0,gagal:0}`).
  - `type HasilLangkah = { id: string; status: 'ok'|'gagal'|'berhenti'; masuk: number; gagal: number; pesan?: string; berikut: string | null }`; `jalankanLangkah(id: string, o: { src: Client; bi: Client; sumberId: number; hariIni: string }): Promise<HasilLangkah>`: baca `etl_source` untuk `locationKey`, catat `etl_run` ('jalan'), `periksaKontrak` untuk `Langkah.tabel`; bila ada kolom hilang → `status 'berhenti'`, tulis `dq_check` (`lulus=0`, detail daftar kolom), **tanpa menulis data**; galat lain → `'gagal'` dengan pesan; sukses → `'ok'`. `etl_run` selalu ditutup.

- [ ] **Step 1: Write the failing tests** (`dbUjiOps`, `dbUjiBi`): `periksaKontrak mendeteksi kolom hilang` (buat tabel uji tanpa satu kolom → hasil menyebut kolom itu); `langkah berhenti dan mencatat dq_check bila kolom sumber hilang` (`ALTER TABLE kamar DROP COLUMN luas_m2` di database uji, jalankan `dim`; `status==='berhenti'`, `dq_check.lulus=0`, `dim_room` kosong); `etl_run tertutup dengan status ok`; `berikut` menunjuk langkah berikutnya, `null` di langkah terakhir; `sumber.ts adalah satu-satunya berkas ETL yang menyebut tabel warisan` (baca semua `src/lib/bi/etl/*.ts` kecuali `sumber.ts`; tidak ada kecocokan `\b(payment|jurnal_transaksi|coa|income_non_rent)\b` pada kode non-komentar).
- [ ] **Step 2:** `npx tsx --test src/lib/bi/etl/inti.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi sesuai Interfaces.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): inti ETL dan kontrak sumber`.

---

### Task 5: Pemuat dimensi

**Files:**
- Create: `src/lib/bi/etl/dim.ts`, `src/lib/bi/etl/dim.test.ts`
- Modify: `src/lib/bi/etl/jalankan.ts` (sambungkan langkah `dim`)

**Interfaces:**
- Consumes: `KonteksEtl`, `LANGKAH` (Task 4).
- Produces: `bangunDimDate(dari: string, sampai: string): DimDateRow[]` (murni; `date_key` = `yyyymmdd`; `is_weekend` Sabtu/Minggu; `quarter` 1–4); `pseudonim(idPenghuni: string, garam: string): string` (sha256 hex dari `garam + ':' + id`; galat bila garam kosong); `muatDim(k: KonteksEtl): Promise<{ masuk: number; gagal: number }>` mengisi `dim_date` (dari tanggal tertua di sumber sampai `hariIni` + 365 hari), `dim_room` (SCD tipe 2: bila tipe, luas, fasilitas, atau `rentable_flag` berubah, tutup baris aktif dengan `valid_to = hariIni` lalu tambah baris baru; `rentable_flag = 0` bila ada baris `kamar_maintenance` yang belum ditutup, selain itu 1; periksa kolom di `db/schema/036_kamar_maintenance.sql`), `dim_tenant` (kunci `pseudonim`, `acquisition_source` dari `booking.sumber_leads`, tanpa nama/nopol/kontak), `dim_account` dari `akt_akun` (`capex_opex = 'CAPEX'` bila `kelompok='Aset'` dan `arus_kas='Investasi'`, `'OPEX'` bila `kelompok='Beban'`, selain itu NULL).

- [ ] **Step 1: Write the failing tests:** `bangunDimDate('2026-12-31','2027-01-02')` → 3 baris, `2027-01-01` kuartal 1; `is_weekend` benar untuk 2026-12-19 (Sabtu); `pseudonim` stabil, berbeda untuk id berbeda, melempar bila garam kosong; `dim_room membuat versi baru saat tipe berubah` (muat, ubah `tipe_kamar`, muat lagi: dua baris, yang lama `valid_to` terisi, tepat satu aktif); `muatDim dua kali tidak menggandakan baris`; `dim_tenant tidak memuat nama` (nama uji "Budi Contoh" tidak ditemukan di tabel BI mana pun lewat pencarian teks seluruh kolom); `dim_account menandai CAPEX dan OPEX`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/etl/dim.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi; upsert berdasarkan kunci alami (`sumber_id` + `ref`, atau kolom UNIQUE).
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): ETL dimensi`.

---

### Task 6: Pemuat riwayat harga

**Files:**
- Create: `src/lib/bi/etl/harga.ts`, `src/lib/bi/etl/harga.test.ts`
- Modify: `src/lib/bi/etl/jalankan.ts` (langkah `harga`)

**Interfaces:**
- Consumes: `kamar_harga_log` (Task 3), `KonteksEtl`.
- Produces: `ringkasLog(rows: LogRow[]): PerubahanHarga[]` (murni; satu perubahan per `(tipe_kamar, tier, diubah_pada, harga_lama, harga_baru)`, jadi update massal N kamar = 1 perubahan); `muatHarga(k: KonteksEtl): Promise<{ masuk: number; gagal: number }>`. Tiga sumber ke `harga_kamar_riwayat`: (a) log → `asal 'log'`, `keyakinan 'tinggi'`; (b) snapshot: bila tarif berlaku di `kamar` per tipe berbeda dari baris aktif terakhir → baris baru `asal 'snapshot'`, `keyakinan 'sedang'`, `valid_from = hariIni`; (c) rekonstruksi sekali (dilewati bila sudah ada baris `rekonstruksi_*` untuk lokasi itu) dari `invoice_sewa` (`void_pada IS NULL`, `periode_awal`, `tipe_kamar`, `harga_sewa`, `jumlah_bulan`) dan `booking` (`tanggal_booking`, `harga_disepakati`, `durasi_bulan`) → `rekonstruksi_invoice`/`rekonstruksi_booking`, `keyakinan 'rendah'`. Interval berurutan per `(tipe_kamar, tier)`: `valid_to` baris sebelumnya = `valid_from` baris berikutnya; baris terakhir `valid_to NULL`.
- Satuan `nominal` harus sama dengan kolom `kamar.harga_*` yang bersangkutan. Tentukan dari `src/app/api/ops/admin/kamar/route.ts` dan `src/lib/invoice/` apakah itu per bulan atau total paket, tulis hasilnya sebagai satu komentar di `harga.ts`, dan konversi data invoice/booking ke satuan itu. `jumlah_bulan` di luar {1,2,3,6,9,12} dilewati dan dihitung sebagai `gagal`.

- [ ] **Step 1: Write the failing tests:** `ringkasLog meringkas update massal per tipe menjadi satu perubahan` (3 baris log sama → 1); `log menghasilkan interval berurutan tanpa celah` (dua perubahan berturut-turut: `valid_to` pertama = `valid_from` kedua, terakhir NULL); `snapshot hanya menambah baris bila tarif berbeda` (muat dua kali tanpa perubahan → jumlah baris tetap); `rekonstruksi melewati invoice void` ; `rekonstruksi idempoten` (dua kali muat → jumlah sama); `jumlah_bulan tak dikenal dihitung gagal`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/etl/harga.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): ETL riwayat harga`.

---

### Task 7: Pemuat fakta (okupansi, sewa, keuangan, maintenance) dan cek kualitas

**Files:**
- Create: `src/lib/bi/etl/fakta.ts`, `src/lib/bi/etl/fakta.test.ts`
- Modify: `src/lib/bi/etl/jalankan.ts` (langkah `okupansi`, `sewa`, `keuangan`, `maintenance`)

**Interfaces:**
- Consumes: `dim_room`, `dim_tenant`, `dim_account` (Task 5).
- Produces: `hitungOkupansi(hunian: { noKamar: string; mulai: string; selesai: string | null }[], kamar: { noKamar: string; dari: string; sampai: string | null; rentable: boolean }[], dari: string, sampai: string): { tanggal: string; noKamar: string; available: boolean; occupied: boolean; bentrok: boolean }[]` (murni; terisi bila `mulai <= d` dan (`selesai` NULL atau `d < selesai`); tanggal keluar dihitung kosong; `bentrok` bila ≥2 hunian menutupi kamar-hari yang sama); `muatOkupansi`, `muatSewa`, `muatKeuangan`, `muatMaintenance`: `(k: KonteksEtl) => Promise<{ masuk: number; gagal: number }>`.
- Sumber: sewa dari `akt_tagihan` jenis `'sewa'` (`void_pada IS NULL`; `bruto`, `diskon`, `total`, periode; kamar/penghuni lewat `id_penghuni` → `occupancy_history`); pembayaran dari `akt_alokasi` + `akt_transaksi` (tanggal bayar), **tanpa** alokasi yang transaksinya sudah dibalik (`NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = a.transaksi_id)`), tanggal jatuh tempo dari `akt_jadwal_cicilan` bila ada, selain itu `periode_awal` tagihan (sewa dibayar di muka; pilihan rencana); beban dan CAPEX dari `akt_jurnal` × `akt_akun` (nilai = debit − kredit; CAPEX = akun `Aset` dengan `arus_kas 'Investasi'`); maintenance dari `maintenance_cm` dan `maintenance_pm` (kolom tanggal dan biaya dari `db/baseline.sql`). Semua baris berlabel `actual`, `sumber 'etl'`.
- Cek kualitas ke `dq_check` per proses: `tidak ada kamar-hari bentrok`; `total pembayaran BI = total alokasi bersih di sumber`; `total beban BI = total beban bersih di sumber`.

- [ ] **Step 1: Write the failing tests:** `hitungOkupansi: hari keluar dihitung kosong`; `hitungOkupansi menandai bentrok`; contoh spec: 20 kamar × 30 hari tersedia = 600 kamar-hari, 510 terisi (data uji dibangkitkan) → jumlah `occupied` 510 dan `available` 600; `kamar renovasi (rentable=false) tidak masuk available`; `tagihan void tidak masuk fact_rentals`; `pembayaran yang dibalik tidak masuk fact_payments` (buat transaksi pembalik via `membalik_id`); `muat dua kali tidak menggandakan baris` untuk keempat pemuat; `dq_check total pembayaran lulus` dan `gagal bila fakta diubah manual` (ubah satu `payment_amount` di BI, jalankan pengecekan, `lulus=0`).
- [ ] **Step 2:** `npx tsx --test src/lib/bi/etl/fakta.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi; baca per halaman (misalnya 5.000 baris) agar muat dalam batas waktu fungsi.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): ETL fakta dan cek kualitas`.

---

### Task 8: Funnel dan agregat bulanan

**Files:**
- Create: `src/lib/bi/etl/funnel.ts`, `src/lib/bi/etl/agregat.ts`, `src/lib/bi/etl/agregat.test.ts`
- Modify: `src/lib/bi/etl/jalankan.ts` (langkah `funnel`, `agregat`)

**Interfaces:**
- Produces: `muatFunnel(k: KonteksEtl)`: dari `leads` (`tanggal`, `kamar_dicari`, `budget`, `sumber_leads`) → tahap `lead`; `survey` (`tanggal_survey`, `kamar_ditinjau`) → `survey`; `booking` (`tanggal_booking`, `status_booking`, `alasan_cancel`, `sumber_leads`) → `booking` atau `batal`; `waiting_list` (`tipe`, `budget_max`; tanpa tanggal terstruktur → `tanggal NULL`) → `waiting`. `harga_berlaku` = nominal tier `'1'` di `harga_kamar_riwayat` yang berlaku pada `tanggal` untuk tipe itu (NULL bila tak ada). Tanpa nama dan kontak. `hitungAgregat(i: { pendapatan: number; bebanOpex: number; capex: number; availableRoomDays: number; occupiedRoomDays: number; pendapatanSewa: number; jatuhTempo: number; dibayar: number; piutang: number }): { noi: number; okupansiPct: number | null; revpar: number | null; collectionRate: number | null }` (`noi = pendapatan − bebanOpex`, `okupansiPct = occupied / available × 100`, `revpar = pendapatanSewa / available`, `collectionRate = dibayar / jatuhTempo × 100`; pembagi nol → `null`); `muatAgregat(k: KonteksEtl)` menulis `agg_bulanan` per `(location_key, bulan)`, label `actual`, menimpa baris bulan yang sama.

- [ ] **Step 1: Write the failing tests:** `hitungAgregat: contoh spec 510/600 → okupansi 85` dan `RevPAR = pendapatanSewa / 600`; `NOI mengabaikan CAPEX`; `pembagi nol menghasilkan null`; `collection rate 90 bila dibayar 900 dari jatuh tempo 1000`; `muatFunnel tidak menyimpan nama atau nomor HP` (cek seperti Task 5); `harga_berlaku NULL bila belum ada riwayat`; `muatAgregat dua kali menghasilkan jumlah baris yang sama`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/etl/agregat.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Ulangi Step 2, lalu `npm run test:bi`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): funnel dan agregat bulanan`.

---

### Task 9: API segarkan, status data, halaman Ringkasan

**Files:**
- Create: `src/app/api/bi/segarkan/route.ts`, `src/lib/bi/status.ts`, `src/lib/bi/status.test.ts`, `src/components/bi/TombolSegarkan.tsx`
- Modify: `src/app/(bi)/bi/page.tsx`

**Interfaces:**
- Consumes: `jalankanLangkah`, `LANGKAH` (Task 4), `requireBi` (Task 2), `bacaPilihan`/`kondisiLokasi` (Task 2).
- Produces: `BATAS_BASI_HARI = 7`; `statusBasi(terakhir: string | null, hariIni: string): { basi: boolean; hari: number | null }` (`null` → `basi true`, `hari null`); `POST /api/bi/segarkan` body `{ langkah?: string }`: tanpa `langkah` mengembalikan `{ langkah: string[] }`; dengan `langkah` menjalankan satu langkah dan mengembalikan `HasilLangkah`; menolak non-owner (401/403 sesuai `requireBi`), menolak id tak dikenal (400), dan menjawab 409 bila ada `etl_run` berstatus `'jalan'` yang dimulai kurang dari 5 menit lalu. Sumber dibuka dari `etl_source` (`process.env[env_url]`, `process.env[env_token]`; bila `env_url === 'TURSO_DATABASE_URL'` pakai `turso()`). `TombolSegarkan`: memanggil langkah berurutan, menampilkan kemajuan dan galat, lalu `router.refresh()`. Halaman `/bi`: kartu okupansi, RevPAR, pendapatan, NOI bulan terakhir dan tabel 12 bulan dari `agg_bulanan` sesuai filter; teks "Terakhir diperbarui …" dengan peringatan bila `statusBasi().basi`; lokasi berstatus `rencana` menampilkan "Properti B berstatus rencana: belum ada data operasional" dan **tidak** menampilkan angka; mode gabungan hanya menjumlahkan lokasi `operasional`.

- [ ] **Step 1: Write the failing test** `status.test.ts`: `statusBasi(null, '2026-12-17')` → `{basi:true, hari:null}`; 7 hari lalu → `basi false`; 8 hari lalu → `basi true, hari 8`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/status.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi semua berkas di atas. "Terakhir diperbarui" = `selesai` terbaru dari `etl_run` yang seluruh langkahnya `ok` dalam satu putaran.
- [ ] **Step 4:** Ulangi Step 2, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): segarkan data dan halaman ringkasan`.

---

### Task 10: Pindah Kalkulator Bisnis

**Files:**
- Move (`git mv`): `src/components/kalkulator/*` → `src/components/bi/kalkulator/`; `src/lib/kalkulator/*` → `src/lib/bi/kalkulator/` (termasuk berkas `*.test.ts`); perbaiki semua impor.
- Delete: `src/lib/bi/kalkulator/skema-db.ts` (+ tes DDL di `skema.test.ts` yang menjaga `db/schema/037_kalkulator_skenario.sql`); `src/app/api/dashboard/kalkulator/route.ts`
- Create: `src/app/api/bi/kalkulator/route.ts`, `src/app/(bi)/bi/kalkulator/page.tsx`, `src/lib/bi/kalkulator/salin.ts`, `src/lib/bi/kalkulator/salin.test.ts`, `scripts/salin-kalkulator-ke-bi.ts`
- Modify: `config/dashboard-nav.ts` (hapus entri `kalkulator` di `owner.pages`), `src/app/(dashboard)/dashboard/[view]/page.tsx` (hapus cabang `view === 'kalkulator'` dan impor kalkulator; tambah `if (view === 'kalkulator') redirect('/bi/kalkulator')` sebelum pencarian halaman), `src/app/(dashboard)/dashboard/page.tsx` (impor `hanyaOwner` dari `@/lib/core/roles`), `src/lib/bi/kalkulator/skema.ts` (hapus `hanyaOwner` lokal), `package.json` (hapus `test:kalkulator`, tesnya ikut `test:bi`), `src/lib/bi/kalkulator/akses.test.ts`, `docs/CATATAN-TEKNIS.md` (bagian BI dan catatan pemindahan)

**Interfaces:**
- Consumes: `biDb()`, `requireBi()`, tabel `skenario` (Task 1/2).
- Produces: `GET/POST/PUT /api/bi/kalkulator` dengan bentuk payload yang sama seperti rute lama (`{id, nama, data, diubah_pada}`; hapus lunak lewat `{id, hapus: true}`; batas 65.536 byte dan 100 skenario tetap), tersimpan di `skenario` dengan `template 'kalkulator_kost'`, `input` = JSON data, `location_key` NULL; audit tetap lewat `writeAudit` dengan `moduleId 'kalkulator'`. `salinKalkulator(ops: Client, bi: Client): Promise<{ disalin: number; dilewati: number }>`: menyalin semua baris `kalkulator_skenario` (termasuk yang `dihapus_pada` terisi) ke `skenario` dengan `sumber_ref = 'kalkulator_skenario:' || id`; baris yang `sumber_ref`-nya sudah ada dilewati. Skrip: dry-run default (hanya menghitung), `--commit` menyalin; **tidak menghapus** tabel lama.

- [ ] **Step 1: Write the failing tests:** `salin.test.ts`: `menyalin semua baris termasuk yang dihapus lunak` (3 baris, 1 terhapus → `disalin 3`, `dihapus_pada` terbawa); `idempoten` (panggilan kedua `disalin 0, dilewati 3`); `isi input sama persis dengan data lama`. `akses.test.ts` (diperbarui): `kalkulator tidak ada lagi di menu Dashboard` (`canOpenView('owner','kalkulator') === false`; `ROLE_NAV.owner.pages` tanpa id `kalkulator`); tes Pengawas dan Analitik yang ada tetap lulus.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/kalkulator/salin.test.ts src/lib/bi/kalkulator/akses.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Lakukan pemindahan, tulis rute dan halaman BI (komponen `KalkulatorBisnis` memanggil `/api/bi/kalkulator`; periksa `fetch(` di `src/components/bi/kalkulator/`), `salin.ts`, skrip, dan sisanya.
- [ ] **Step 4:** `npm run test:bi`, `npm run typecheck`, lalu `npx tsx --test src/lib/laporan-bulanan/**/*.test.ts`. Expected: PASS semuanya (laporan bulanan tidak terpengaruh).
- [ ] **Step 5:** Commit `feat(bi): pindahkan Kalkulator Bisnis ke BI`.

---

### Task 11: E2E, dokumentasi, verifikasi akhir

**Files:**
- Modify: `e2e/siapkan-db.ts` (buat `e2e/.tmp/bi.db` lewat `migrasiBi`), `playwright.config.ts` (env `BI_TURSO_DATABASE_URL` ke berkas itu, `BI_TURSO_AUTH_TOKEN: ''`, `BI_SALT: 'e2e-garam'`), `docs/CATATAN-TEKNIS.md`
- Create: `e2e/bi.spec.ts`

- [ ] **Step 1: Write the failing e2e** `e2e/bi.spec.ts` (ikuti cara `e2e/akses.spec.ts` memilih role): owner membuka `/bi`, filter "Properti B" menampilkan teks "rencana" dan tidak ada kartu angka; klik "Segarkan data" selesai dan menampilkan "Terakhir diperbarui"; kalkulator terbuka di `/bi/kalkulator`, skenario bisa dibuat dan disimpan; `/dashboard/kalkulator` berakhir di `/bi/kalkulator`; menu Analitik `/dashboard/analitik` masih terbuka; role admin membuka `/bi` berakhir di `/dashboard`, dan `POST /api/bi/segarkan` oleh admin ditolak.
- [ ] **Step 2:** `npx playwright test e2e/bi.spec.ts`. Expected: FAIL sebelum konfigurasi, PASS sesudah.
- [ ] **Step 3:** Selesaikan konfigurasi e2e dan tulis bagian BI di `docs/CATATAN-TEKNIS.md` (tujuan, env, urutan langkah ETL, kontrak sumber, larangan tabel warisan, cara menambah sumber Properti B).
- [ ] **Step 4:** Verifikasi penuh: `npm run typecheck`, `npm test`, `npx playwright test`, `npm run build`. Expected: semuanya hijau; bila tes e2e lama gagal karena kalkulator, perbaiki selektornya, bukan perilakunya.
- [ ] **Step 5:** Commit `test(bi): e2e dan dokumentasi`.

---

## Langkah produksi (bukan tugas agen; tiap langkah menunggu perintah owner)

1. Buat database Turso BI baru; isi `BI_TURSO_DATABASE_URL`, `BI_TURSO_AUTH_TOKEN`, `BI_SALT` di Vercel.
2. Cadangkan database operasional, latih migrasi 006 di salinan lokal, lalu `npm run migrate -- --commit` ke operasional.
3. `npm run migrate:bi -- --commit`; deploy; tekan "Segarkan data" pertama kali.
4. `npx tsx scripts/salin-kalkulator-ke-bi.ts --commit`, bandingkan jumlah skenario di UI.
5. Setelah beberapa hari terbukti, hapus `kalkulator_skenario` dan `db/schema/037_kalkulator_skenario.sql` (rencana terpisah, perlu persetujuan eksplisit).
