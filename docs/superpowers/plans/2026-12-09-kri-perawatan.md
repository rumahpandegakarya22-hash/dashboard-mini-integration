# KRI Perawatan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owner dan Operasional melihat perawatan rutin yang akan datang atau lewat jadwal (servis AC, inspeksi kelistrikan, dst.), dan Telegram mengirim pengingatnya.

**Architecture:** Tabel aturan `kri_aturan` dikelola Owner. Status dihitung saat dibaca dari tiket `maintenance_pm` berstatus Selesai yang cocok (fasilitas + jenis perawatan), tanpa kolom status tersimpan. Penghitung murni di `src/lib/kri/`, mengikuti pola `src/lib/pengingat/` dan `src/lib/poin/`. Pengingat tagihan dipindah ke Status Kamar, beranda hanya kartu ringkas.

**Tech Stack:** Next.js 16, React 19, TypeScript, Turso (libSQL), zod, `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-kri-perawatan-design.md`

## Global Constraints

- Bahasa UI dan pesan: Indonesia. Status tampil sebagai "Lewat", "Akan datang", "Aman" (kata "dini" tidak dipakai).
- "Hari ini" dihitung WIB: pakai `hariIniIso()` dari `src/lib/format-tanggal.ts`.
- Tanggal disimpan `YYYY-MM-DD`. Jatuh tempo = terakhir + `interval_hari`. Lewat bila hari ini > jatuh tempo; hari jatuh tempo itu sendiri = Akan datang.
- Akan datang bila 0 ≤ (jatuh tempo − hari ini) ≤ `akan_datang_hari` (bawaan 14, per aturan).
- Tiket dihitung hanya bila `status = 'Selesai'`, `tanggal_selesai` terisi dan ≤ hari ini.
- Telegram: satu chat (`TELEGRAM_CHAT_ID`), pesan KRI terpisah dari pesan tagihan, tahap `akan_datang` sekali per jatuh tempo, `lewat` sekali lalu diulang tiap 7 hari (putaran = `floor(hari lewat / 7)`).
- Akses: kelola aturan = Owner. Lihat KRI = Owner dan Operasional. Tagihan di Status Kamar = Owner, Admin, Sales. Cek role di server sebelum data dibaca.
- Gagal memuat ditampilkan sebagai gagal, tidak pernah sebagai nol atau "aman".
- Jangan commit atau push tanpa izin Owner; langkah Commit dikerjakan hanya bila diminta. Kerja di branch `feat/kri-perawatan`.
- Komentar kode minimal. Tes: `npm run test:kri` (ditambah di Task 1), `npm run typecheck`.

## Review Focus

- Tiket Selesai bertanggal masa depan tidak boleh menutup KRI (Task 2).
- Nama fasilitas beda huruf besar atau spasi ujung ("ac ") tetap cocok (Task 2).
- Aturan tanpa jenis perawatan menangkap semua jenis; dua aturan dengan fasilitas sama dinilai sendiri-sendiri (Task 2).
- Aturan nonaktif hilang dari kartu, Telegram, dan pilihan form, tetapi tiket lama berfasilitas itu tetap bisa dibuka di form ubah (Task 2, 4).
- Cron dijalankan dua kali bersamaan atau gagal di tengah: tidak ada pesan ganda, klaim dilepas bila kirim gagal, dan satu proses gagal tidak menghentikan yang lain (Task 7).

---

### Task 1: Skema database dan penghitung murni

**Files:**
- Create: `db/schema/042_kri.sql`, `src/lib/kri/hitung.ts`, `src/lib/kri/hitung.test.ts`, `src/lib/kri/skema.ts`, `src/lib/kri/skema.test.ts`
- Modify: `package.json` (script `test:kri`: `tsx --test "src/lib/kri/**/*.test.ts"`)

**Interfaces:**
- Produces (`hitung.ts`):
  - `type StatusKri = 'lewat' | 'akan_datang' | 'aman'`
  - `interface AturanKri { id: number; nama: string; fasilitas: string; jenisPerawatan: string | null; intervalHari: number; akanDatangHari: number; tanggalAwal: string; aktif: boolean }`
  - `interface HasilKri { aturan: AturanKri; terakhir: string; jatuhTempo: string; sisaHari: number; status: StatusKri }` (`sisaHari` = jatuh tempo − hari ini; negatif = lewat)
  - `hitungKri(a: AturanKri, tanggalSelesai: string[], hariIni: string): HasilKri` (terakhir = tanggal terbaru dari `tanggalSelesai` dan `a.tanggalAwal`)
  - `urutkanKri(h: HasilKri[]): HasilKri[]` (lewat, akan_datang, aman; di dalamnya `sisaHari` naik)
  - `ringkasKri(h: HasilKri[]): Record<StatusKri, number>`
  - `putaranLewat(sisaHari: number): number` (`floor(-sisaHari / 7)`)
- Produces (`skema.ts`): `AturanKriSkema` (zod) dengan tipe `AturanKriInput = { id?: number; nama: string; fasilitas: string; jenisPerawatan: string | null; intervalHari: number; akanDatangHari: number; tanggalAwal: string; aktif: boolean }`. Aturan: `nama` dan `fasilitas` di-trim, 1–80 karakter; `jenisPerawatan` kosong menjadi `null`; `intervalHari` bulat 1–3650; `akanDatangHari` bulat 0–365 (bawaan 14); `tanggalAwal` harus tanggal `YYYY-MM-DD` valid.
- Skema `042_kri.sql`: `kri_aturan(id INTEGER PK AUTOINCREMENT, nama TEXT NOT NULL, fasilitas TEXT NOT NULL, jenis_perawatan TEXT, interval_hari INTEGER NOT NULL, akan_datang_hari INTEGER NOT NULL DEFAULT 14, tanggal_awal TEXT NOT NULL, aktif INTEGER NOT NULL DEFAULT 1, dibuat_oleh TEXT, dibuat_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)` dengan `CREATE UNIQUE INDEX ... ON kri_aturan (lower(nama))`; `kri_pengingat_log(aturan_id INTEGER NOT NULL, jatuh_tempo TEXT NOT NULL, tahap TEXT NOT NULL, putaran INTEGER NOT NULL DEFAULT 0, dikirim_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (aturan_id, jatuh_tempo, tahap, putaran))`. Semua `IF NOT EXISTS`; komentar `--` tanpa titik-koma (pemecah statement `scripts/apply-schema.ts`).

- [ ] **Step 1: Tulis tes `hitung.test.ts`** (tanggal tetap, tanpa jam sistem):
  - interval 90, terakhir 2026-09-01, hari ini 2026-12-09 → jatuh tempo 2026-11-30, `sisaHari` −9, `lewat`.
  - hari ini = jatuh tempo → `akan_datang`, `sisaHari` 0.
  - `sisaHari` 14 (batas) → `akan_datang`; 15 → `aman`; `akanDatangHari` 0 dan `sisaHari` 0 → `akan_datang`, 1 → `aman`.
  - `tanggalAwal` lebih baru dari semua tiket → dipakai; tiket lebih baru dari `tanggalAwal` → dipakai tiket; `tanggalSelesai` kosong → `tanggalAwal`.
  - Interval melintasi akhir bulan dan tahun kabisat (2028-02-29 + 1 hari = 2028-03-01).
  - `urutkanKri` dan `ringkasKri` pada tiga aturan campuran; `putaranLewat(-6)=0`, `(-7)=1`, `(-14)=2`.
- [ ] **Step 2: Jalankan, pastikan gagal** — `npm run test:kri` → FAIL (modul belum ada).
- [ ] **Step 3: Implementasi `hitung.ts`.** Tanggal dihitung lewat `Date.UTC` dari string ISO (tanpa zona lokal).
- [ ] **Step 4: Tulis tes `skema.test.ts`:** menerima aturan sah; `jenisPerawatan: ''` → `null`; menolak `intervalHari` 0, −1, 1.5, 3651; menolak `tanggalAwal` `2026-02-30` dan `09/12/2026`; menolak `nama` kosong atau hanya spasi; `akanDatangHari` kosong → 14. Implementasi `skema.ts`.
- [ ] **Step 5: Tulis `042_kri.sql`**, lalu `npm run test:kri` → PASS.
- [ ] **Step 6: Commit** (bila diminta): `feat(kri): skema dan penghitung status`.

### Task 2: Akses database KRI

**Files:**
- Create: `src/lib/kri/db.ts`, `src/lib/kri/db-uji.ts`, `src/lib/kri/db.test.ts`

**Interfaces:**
- Consumes: Task 1 (`AturanKri`, `HasilKri`, `AturanKriInput`, `hitungKri`, `urutkanKri`).
- Produces (`db.ts`), semua menerima `db: Client` sebagai argumen pertama:
  - `bacaAturan(db): Promise<AturanKri[]>` (termasuk nonaktif, urut nama)
  - `simpanAturan(db, a: AturanKriInput, oleh: string): Promise<number>` (tanpa `id` = tambah, dengan `id` = ubah; mengembalikan id; nama ganda → lempar `GalatKri` dengan pesan Indonesia)
  - `bacaKri(db, hariIni: string): Promise<HasilKri[]>` (hanya aturan aktif, sudah diurutkan `urutkanKri`)
  - `fasilitasKri(db): Promise<string[]>` (fasilitas unik dari aturan aktif, urut abjad)
  - `class GalatKri extends Error`
- `db-uji.ts`: `dbUjiKri(): Promise<Client>`, database sementara **berkas** (bukan `:memory:`, lihat `src/lib/poin/db-uji.ts`) berisi tabel `maintenance_pm` minimal (`id_tiket, sumber_laporan, lokasi_item, status, tanggal_selesai`) lalu migrasi 042 lewat `jalankanMigrasi` dari `src/lib/poin/db-uji.ts`.

- [ ] **Step 1: Tulis `db.test.ts`**, tiap tes dengan `dbUjiKri()`:
  - tiket Selesai bertanggal 2026-11-01 cocok → `terakhir` 2026-11-01.
  - tiket Selesai bertanggal masa depan (setelah `hariIni`) diabaikan → pakai `tanggalAwal`.
  - status `Proses`, `Tertunda`, dan `Selesai` dengan `tanggal_selesai` NULL diabaikan.
  - `sumber_laporan` `' ac '` cocok aturan fasilitas `AC` (tanpa membedakan huruf besar/kecil dan spasi ujung).
  - aturan dengan `jenisPerawatan` `Pembersihan Berkala` tidak cocok tiket berjenis `Penggantian Komponen`; aturan tanpa jenis cocok keduanya.
  - dua aturan berfasilitas sama dinilai terpisah.
  - aturan nonaktif tidak ada di `bacaKri` dan `fasilitasKri`, tetap ada di `bacaAturan`.
  - nama aturan ganda (beda huruf besar) → `GalatKri`.
- [ ] **Step 2: Jalankan, pastikan gagal** — `npm run test:kri`.
- [ ] **Step 3: Implementasi `db.ts`.** Satu query tiket per aturan atau satu query semua tiket Selesai dikelompokkan di memori (pilih yang kedua: tabel kecil). Pencocokan: `lower(trim(sumber_laporan)) = lower(trim(fasilitas))`; `lokasi_item` untuk jenis (catatan kolom tertukar di `src/lib/modules/handlers/maintenance.ts`).
- [ ] **Step 4: Jalankan tes** → PASS. Commit (bila diminta): `feat(kri): akses database dan pencocokan tiket`.

### Task 3: Halaman Aturan KRI (Owner)

**Files:**
- Create: `src/app/api/ops/admin/aturan-kri/route.ts`, `src/app/(ops)/ops/admin/aturan-kri/page.tsx`, `src/components/AturanKriPanel.tsx`
- Modify: `src/components/module-icons.tsx` (tambah `NAV_ATURAN_KRI = { href: '/ops/admin/aturan-kri', label: 'Aturan KRI', icon: ... }`), `src/components/HomeMenu.tsx`, `src/components/AppShell.tsx` (tampilkan hanya Owner, ikuti `NAV_PENGATURAN`/Aturan Poin)

**Interfaces:**
- Consumes: Task 1 dan 2 (`AturanKriSkema`, `bacaAturan`, `simpanAturan`, `GalatKri`).
- Produces: `GET /api/ops/admin/aturan-kri` → `{ ok: true, data: AturanKri[] }`; `PUT` body `{ data: AturanKriInput }` → daftar terbaru. Keduanya hanya Owner (401 belum login, 403 selain Owner). Isian tidak valid → 400 dengan pesan zod pertama; `GalatKri` → 409. Setiap PUT memanggil `writeAudit` (`moduleId: 'aturan-kri'`, `action: 'UPDATE'`) seperti `aturan-poin/route.ts`.

- [ ] **Step 1: Implementasi route** meniru `src/app/api/ops/admin/aturan-poin/route.ts` (fungsi `gate`, `tolak`, audit).
- [ ] **Step 2: Implementasi panel dan halaman** meniru `AturanPoinPanel` dan `aturan-poin/page.tsx`: tabel aturan (nama, fasilitas, jenis, interval, akan datang, tanggal awal, aktif) dengan form tambah dan ubah, tombol nonaktifkan (bukan hapus). Teks bantu di form: "Fasilitas harus sama persis dengan pilihan di form Perawatan Preventif; kosongkan Jenis untuk semua jenis".
- [ ] **Step 3: Verifikasi di browser** (`preview_start`, folder utama sesuai memori proyek): login Owner, tambah aturan "Servis AC" (fasilitas AC, jenis Pembersihan Berkala, 90 hari, awal 2026-09-01), ubah, nonaktifkan; coba interval 0 → pesan galat. Login sebagai Operasional → halaman menolak. `npm run typecheck` → bersih.
- [ ] **Step 4: Commit** (bila diminta): `feat(kri): halaman aturan KRI`.

### Task 4: Form Perawatan Preventif

**Files:**
- Modify: `src/lib/master.ts` (case `'kri-fasilitas'` di `getMasterData`), `src/lib/modules/registry.ts` (modul `perawatan-preventif`), `src/lib/modules/handlers/maintenance.ts`, `src/lib/modules/edit.ts` (`perawatanPreventifEdit`)
- Test: `src/lib/modules/handlers/maintenance.test.ts`

**Interfaces:**
- Consumes: Task 2 (`fasilitasKri`).
- Produces (`maintenance.ts`, diekspor):
  - `fasilitasDariForm(values: Record<string, unknown>): string` (jika `fasilitasItem === 'Lainnya'` pakai `fasilitasLainnya` yang wajib isi, selain itu pakai `fasilitasItem`; hasil di-trim)
  - `wajibTanggalSelesai(status: string, tanggalSelesai: unknown): string | null` (status `Selesai` tanpa tanggal valid → lempar `Error('Tanggal Selesai wajib diisi bila status Selesai.')`; selain itu kembalikan tanggal ISO atau `null`)
- Master `kri-fasilitas` mengembalikan `{ id, label }[]`: fasilitas aktif dari `fasilitasKri` lalu satu butir `{ id: 'Lainnya', label: 'Lainnya (bukan KRI)' }`.
- Registry: `fasilitasItem` jadi `select-async` dengan `master: 'kri-fasilitas'`; tambah `fasilitasLainnya` (`text`, `required: true`, `showIf: { field: 'fasilitasItem', equals: 'Lainnya' }`); `tanggalSelesai` tetap tampil, `required: true` dengan `showIf: { field: 'status', equals: 'Selesai' }`.

- [ ] **Step 1: Tulis `maintenance.test.ts`:** `fasilitasDariForm` untuk `AC` → `'AC'`; `Lainnya` + `' Pompa Air '` → `'Pompa Air'`; `Lainnya` tanpa isian → galat. `wajibTanggalSelesai('Selesai', '')` → galat; `('Selesai', '2026-12-01')` → `'2026-12-01'`; `('Proses', '')` → `null`; `('Selesai', '01/12/2026')` → galat.
- [ ] **Step 2: Jalankan** `npx tsx --test src/lib/modules/handlers/maintenance.test.ts` → FAIL.
- [ ] **Step 3: Implementasi** kedua fungsi; `submitPerawatanPreventif` memakai keduanya untuk `fasilitasItem` dan `tanggalSelesai`.
- [ ] **Step 4: Form ubah.** `list` mengembalikan `fasilitasItem` = fasilitas tiket bila masih ada di `fasilitasKri`, selain itu `'Lainnya'` dengan `fasilitasLainnya` = nilai lama (supaya tiket lama atau aturan yang sudah nonaktif tetap bisa dibuka). `save` memakai `fasilitasDariForm` dan `wajibTanggalSelesai`. Tambah tes untuk pemetaan ini dengan memisahkan logikanya ke fungsi murni `pilihFasilitasEdit(nilai: string, aktif: string[]): { fasilitasItem: string; fasilitasLainnya: string }`.
- [ ] **Step 5: Verifikasi** di browser: form Perawatan Preventif menampilkan pilihan dari aturan + Lainnya; pilih Selesai tanpa tanggal → ditolak server; ubah tiket lama bertulis bebas → terbuka sebagai Lainnya. `npm run typecheck` → bersih.
- [ ] **Step 6: Commit** (bila diminta): `feat(kri): form perawatan memakai fasilitas baku dan Selesai wajib bertanggal`.

### Task 5: Kartu beranda, halaman Risiko Perawatan, kartu dashboard Owner

**Files:**
- Create: `src/components/KartuRingkas.tsx`, `src/components/RisikoPerawatanDaftar.tsx`, `src/components/dashboard/KartuRisikoPerawatan.tsx`, `src/app/(ops)/ops/admin/risiko-perawatan/page.tsx`, `src/lib/kri/akses.ts`, `src/lib/kri/akses.test.ts`
- Modify: `src/app/(ops)/ops/page.tsx`, `src/app/(dashboard)/dashboard/page.tsx`, `src/app/(dashboard)/dashboard/[view]/page.tsx` (di samping `PanelPengecualian`, hanya Owner), `src/components/module-icons.tsx` (`NAV_RISIKO_PERAWATAN`), `src/components/HomeMenu.tsx`, `src/components/AppShell.tsx`

**Interfaces:**
- Consumes: Task 2 (`bacaKri`, `ringkasKri`).
- Produces:
  - `bolehLihatKri(role: Role): boolean` di `akses.ts` (owner dan operasional).
  - `KartuRingkas` props: `{ judul: string; href: string; butir: { label: string; jumlah: number; nada: 'merah' | 'kuning' | 'biru' }[]; gagal?: boolean }`. Menampilkan butir berjumlah > 0; semua nol → teks "Tidak ada"; `gagal` → pesan gagal dengan `role="alert"`.
  - `RisikoPerawatanDaftar` props: `{ hasil: HasilKri[] | null }` (null = gagal); baris: nama KRI, terakhir dilakukan, jatuh tempo, selisih hari ("lewat 9 hari" / "3 hari lagi" / "hari ini"), urut lewat, akan datang, aman; tanda tidak hanya warna (ikon + teks status).
  - Halaman `/ops/admin/risiko-perawatan` hanya untuk yang lolos `bolehLihatKri`.

- [ ] **Step 1: Tes `akses.test.ts`:** owner dan operasional true; admin_finance, sales, marketing, pengawas false.
- [ ] **Step 2: Implementasi `akses.ts`, `KartuRingkas`, `RisikoPerawatanDaftar`, halaman.** Server membaca `bacaKri(turso(), hariIniIso())` hanya setelah `bolehLihatKri`; error ditangkap dan dikirim sebagai `null`.
- [ ] **Step 3: Beranda Mini App.** Kartu "Risiko Perawatan" (butir: lewat merah, akan datang kuning) untuk yang berhak, ditaruh di tempat kartu tagihan sekarang. Kartu `KartuRisikoPerawatan` di dashboard Owner di bawah `PanelPengecualian`.
- [ ] **Step 4: Menu.** Tambah "Risiko Perawatan" ke bagian "Kamar" di `HomeMenu` dan sidebar `AppShell` untuk Owner dan Operasional.
- [ ] **Step 5: Verifikasi di browser:** data uji (aturan di Task 3 dengan tanggal awal sehingga satu lewat, satu akan datang, satu aman) tampil benar di beranda, halaman rincian, dan dashboard Owner; Operasional melihat beranda dan rincian tetapi tidak halaman Aturan; Admin tidak melihat kartu KRI. Matikan koneksi DB atau paksa error → kartu menampilkan gagal. `npm run test:kri`, `npm run typecheck` → bersih.
- [ ] **Step 6: Commit** (bila diminta): `feat(kri): kartu beranda, halaman rincian, kartu dashboard owner`.

### Task 6: Pindahkan rincian tagihan ke Status Kamar

**Files:**
- Modify: `src/app/(ops)/ops/page.tsx`, `src/app/(ops)/ops/admin/status-kamar/page.tsx`, `src/components/HomeMenu.tsx`, `src/components/AppShell.tsx`
- Create: `src/lib/pengingat/ringkas.ts`, `src/lib/pengingat/ringkas.test.ts`

**Interfaces:**
- Consumes: `muatKartuTagihan(): Promise<Record<Tahap, KartuTagihan[]> | null>` (`src/lib/pengingat/beranda.ts`), `bolehLihatPengingat(role)`, `KartuRingkas` (Task 5).
- Produces: `ringkasTagihan(daftar: Record<Tahap, KartuTagihan[]>): { label: string; jumlah: number; nada: 'merah' | 'kuning' | 'biru' }[]` (terlambat merah, jatuh tempo kuning, pengingat biru, urutan `URUTAN_TAHAP`, label `JUDUL_TAHAP`).

- [ ] **Step 1: Tulis `ringkas.test.ts`:** tiga tahap berisi 3, 2, 1 kartu → tiga butir berjumlah itu dengan nada merah, kuning, biru dan urutan terlambat, jatuh tempo, pengingat; semua kosong → semua jumlah 0.
- [ ] **Step 2: Jalankan** `npx tsx --test src/lib/pengingat/ringkas.test.ts` → FAIL, implementasi `ringkas.ts`, → PASS.
- [ ] **Step 3: Beranda** memakai `KartuRingkas` (judul "Tagihan", `href` `/ops/admin/status-kamar`, butir dari `ringkasTagihan`; `gagal` bila `muatKartuTagihan` mengembalikan `null`) menggantikan `<PengingatTagihan>`.
- [ ] **Step 4: Status Kamar** menampilkan `<PengingatTagihan daftar={...}>` di atas `StatusKamarPanel` bila `bolehLihatPengingat(role)`. Akses halaman diperluas ke Sales, tetapi `StatusKamarPanel` hanya dirender untuk owner, admin_finance, operasional; Sales hanya melihat bagian tagihan. Data tagihan hanya dibaca bila role berhak.
- [ ] **Step 5: Menu "Kamar"** (beranda dan sidebar) terlihat juga oleh Sales, memakai variabel akses baru, tidak mengubah `canInspeksi` yang dipakai bagian lain.
- [ ] **Step 6: Verifikasi di browser:** Owner, Admin, Sales melihat kartu ringkas di beranda dan rincian lengkap (tombol WhatsApp berfungsi) di Status Kamar; Sales tidak melihat panel ubah status kamar dan `/api/ops/admin/status-kamar` tetap menolak Sales; Operasional tidak melihat tagihan. `npm run typecheck` → bersih.
- [ ] **Step 7: Commit** (bila diminta): `feat(pengingat): rincian tagihan pindah ke Status Kamar, beranda kartu ringkas`.

### Task 7: Pengingat Telegram KRI di cron yang ada

**Files:**
- Create: `src/lib/kri/pengingat.ts`, `src/lib/kri/pengingat.test.ts`, `src/lib/kri/cron.ts`, `src/lib/kri/cron.test.ts`
- Modify: `src/app/api/cron/pengingat-tagihan/route.ts`, `docs/PANDUAN-PEMAKAIAN.md` (bagian Operasional dan Owner: Aturan KRI, Risiko Perawatan, Tagihan di Status Kamar)

**Interfaces:**
- Consumes: Task 2 (`bacaKri`), `kirimTelegram` dan `jalankanPengingat` dari `src/lib/pengingat/telegram.ts`.
- Produces:
  - `susunPesanKri(hasil: HasilKri[], tautan: string): { teks: string; isi: HasilKri[] }[]` (judul "Risiko perawatan", dua bagian "Lewat" dan "Akan datang", HTML di-escape, setiap pesan ≤ 4096 karakter)
  - `jalankanPengingatKri(db: Client, kirim: (teks: string) => Promise<void>, hariIni: string, tautan: string): Promise<{ terkirim: number }>` (tahap `akan_datang` putaran 0; tahap `lewat` putaran `putaranLewat(sisaHari)`; klaim lewat `INSERT ... ON CONFLICT DO NOTHING RETURNING` lalu kirim; kirim gagal → klaim yang belum terkirim dihapus dan galat dilempar, pola `jalankanPengingat`)
  - `jalankanBeruntun(proses: Record<string, () => Promise<unknown>>): Promise<{ hasil: Record<string, { ok: true; data: unknown } | { ok: false; error: string }>; gagal: boolean }>` (semua proses dijalankan berurutan walau ada yang gagal)

- [ ] **Step 1: Tulis `pengingat.test.ts`** dengan `dbUjiKri()` dan `kirim` palsu:
  - aturan akan datang → satu pesan; dijalankan ulang di hari yang sama → 0 pesan.
  - aturan lewat 3 hari → terkirim; hari berikutnya (lewat 4 hari) → tidak; lewat 7 hari → terkirim lagi; lewat 8 hari → tidak; lewat 14 hari → terkirim.
  - `kirim` melempar galat → klaim dilepas, jalankan lagi dengan `kirim` sehat → terkirim.
  - dua `jalankanPengingatKri` bersamaan (`Promise.all`) → total pesan terkirim sama dengan jumlah aturan, tidak ganda.
  - aturan nonaktif dan aturan aman → tidak dikirim.
  - `susunPesanKri` dengan 80 aturan → beberapa pesan, tiap panjangnya ≤ 4096, semua aturan muncul tepat sekali; nama berisi `<b>&` ter-escape.
- [ ] **Step 2: Tulis `cron.test.ts`:** proses pertama melempar galat → proses kedua tetap jalan, `gagal` true, hasil memuat pesan galat; semua sukses → `gagal` false.
- [ ] **Step 3: Jalankan** `npm run test:kri` → FAIL. Implementasi `pengingat.ts` (tabel log `kri_pengingat_log`) dan `cron.ts`. → PASS.
- [ ] **Step 4: Ubah route cron.** Panggil `jalankanBeruntun({ tagihan: ..., kri: ... })`; tautan KRI = `<origin>/ops/admin/risiko-perawatan`; token dan chat ID memakai env yang sama (500 bila belum diset, seperti sekarang). Bila `gagal`, kembalikan status 500 beserta hasil per proses; log galat tanpa token (pola `kirimTelegram`).
- [ ] **Step 5: Verifikasi lokal:** jalankan route dengan `CRON_SECRET` dan Telegram palsu (atau `kirim` yang mencatat ke konsol) terhadap salinan database; pastikan satu panggilan menghasilkan pesan tagihan dan pesan KRI terpisah, panggilan kedua menghasilkan 0 pesan baru. `npm run test:kri`, `npm run typecheck` → bersih.
- [ ] **Step 6: Perbarui `docs/PANDUAN-PEMAKAIAN.md`** secukupnya (tiga hal di atas) dan terapkan skema ke Turso setelah izin Owner: `npx tsx scripts/apply-schema.ts db/schema/042_kri.sql` (dry-run dulu, lalu `--commit`).
- [ ] **Step 7: Commit** (bila diminta): `feat(kri): pengingat Telegram KRI di cron yang ada`.
