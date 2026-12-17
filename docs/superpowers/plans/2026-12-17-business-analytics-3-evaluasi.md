# Business Analytics 3: Evaluasi (pertumbuhan, harga vs segmen, elastisitas)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modul `/bi/evaluasi` yang menjawab: bagaimana pertumbuhan bisnis tahun ke tahun (dan apa penyebabnya), apakah harga sewa sesuai segmen dan kemampuan membayar calon penyewa, dan berapa elastisitas penghuni, dengan penjaga kecukupan data.

**Architecture:** Fungsi statistik murni di `src/lib/bi/evaluasi/`, dibaca dari database BI (`agg_bulanan`, `harga_kamar_riwayat`, `fact_funnel`, `fact_rentals`, `dim_tenant`, `peristiwa_harga`). Setiap analisis punya gerbang kecukupan: bila data kurang, halaman menampilkan kemajuan, bukan angka.

**Tech Stack:** TypeScript, `node:test` via `tsx --test`, Next.js, komponen chart yang ada.

**Spec:** `docs/superpowers/specs/2026-12-17-business-analytics-design.md` (bagian "Riwayat harga" dan modul Evaluasi). **Prasyarat:** rencana 1 selesai dan "Segarkan data" sudah dijalankan sedikitnya sekali pada data nyata atau uji. Catatan: database operasional saat ini berisi data dummy, jadi hasil bermakna baru terkumpul sesudah data nyata.

## Global Constraints

- Akses Owner saja. Hanya membaca database BI; tidak ada tulisan ke database operasional.
- Label: semua tampilan memakai data `actual`; kurva kemauan membayar selalu berlabel "estimasi niat (bukan perilaku)".
- Elastisitas hanya tampil bila `periksaKecukupan` lolos: ≥3 perubahan harga pada tipe kamar yang sama berjarak ≥30 hari, ≥20 prospek di tiap rentang harga yang dibandingkan, dan rentang tidak tumpang tindih dengan `peristiwa_harga`. Angka ambang ada di `ATURAN_BAWAAN` (pilihan spec, dapat diubah di satu tempat).
- Setiap hasil memuat keterangan "korelasi bukan sebab-akibat".
- Properti B (rencana): halaman menampilkan keterangan rencana, tidak ada angka.
- Tidak ada data pribadi baru di database BI: segmen hanya `pekerjaan` (Karyawati/Mahasiswi); `institusi`, `program_studi`, `asal_daerah`, nama, dan kontak tidak disalin.
- Pembagi nol dan sampel kecil menghasilkan `null`, tidak pernah `NaN`/`Infinity`.
- Komit hanya ke branch `feat/bi`; tanpa push dan deploy.

## Review Focus

1. Data kurang dari 13 bulan: pertumbuhan tahunan menampilkan "belum cukup" dengan jumlah bulan terkumpul, bukan 0% atau NaN.
2. Pendapatan tahun lalu 0: persen pertumbuhan `null`.
3. `leads.budget` kosong atau 0: diabaikan dari kurva dan dihitung terpisah sebagai "tanpa budget".
4. Harga sebelum dan sesudah sama (`p1 = p2`) atau konversi nol di kedua rentang: elastisitas `null`.
5. Rentang harga yang beririsan dengan renovasi atau promosi di `peristiwa_harga`: tidak dibandingkan dan alasannya ditampilkan.
6. Kolom `institusi`, `program_studi`, `asal_daerah` tidak ada di database BI.

---

## File Structure

| Berkas | Tanggung jawab |
|---|---|
| `src/lib/bi/evaluasi/kecukupan.ts`, `scripts/cek-data-evaluasi.ts` | Laporan kecukupan data |
| `db-bi/migrasi/006_agg_pendapatan_sewa.sql` | Kolom `pendapatan_sewa` di `agg_bulanan` |
| `src/lib/bi/etl/segmen.ts` | Mengisi `dim_tenant.customer_segment` |
| `src/lib/bi/evaluasi/pertumbuhan.ts`, `harga-segmen.ts`, `elastisitas.ts` | Statistik murni |
| `src/lib/bi/evaluasi/muat.ts` | Pembaca data BI untuk tiga analisis |
| `src/app/api/bi/peristiwa/route.ts` | CRUD `peristiwa_harga` |
| `src/app/(bi)/bi/evaluasi/page.tsx`, `src/components/bi/evaluasi/*` | UI |

---

### Task 1: Laporan kecukupan data

**Files:**
- Create: `src/lib/bi/evaluasi/kecukupan.ts`, `kecukupan.test.ts`, `scripts/cek-data-evaluasi.ts`

**Interfaces:**
- Produces: `LaporanKecukupan { bulanAgregat: number; bulanPertama: string | null; perubahanHargaPerTipe: { tipe: string; log: number; snapshot: number; rekonstruksi: number }[]; prospekDenganBudget: number; prospekTanpaBudget: number; prospekPerTipe: { tipe: string; jumlah: number }[]; segmenTerisi: number; segmenKosong: number }`; `cekKecukupanData(bi: Client, locationKey: number): Promise<LaporanKecukupan>`. Skrip: mencetak laporan sebagai tabel teks untuk `location_key` 1 dan keluar dengan kode 0.

- [ ] **Step 1: Write the failing test** (`dbUjiBi`, isi data uji): 14 baris `agg_bulanan` → `bulanAgregat 14` dan `bulanPertama` benar; tiga baris riwayat harga tipe `Standar` (satu `log`, dua `rekonstruksi_invoice`) → `{log:1, snapshot:0, rekonstruksi:2}`; dua prospek dengan budget dan satu tanpa → `2` dan `1`; lokasi tanpa data → semua nol, tanpa galat.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/evaluasi/kecukupan.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi dan skrip.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS. Jalankan skrip terhadap database BI lokal bila tersedia dan catat hasilnya di deskripsi komit; angka ini dipakai untuk menilai apakah ambang `ATURAN_BAWAAN` realistis (jangan ubah ambang tanpa persetujuan owner).
- [ ] **Step 5:** Commit `feat(bi): laporan kecukupan data evaluasi`.

---

### Task 2: Segmen penghuni dan pendapatan sewa di agregat

**Files:**
- Create: `db-bi/migrasi/006_agg_pendapatan_sewa.sql`, `src/lib/bi/etl/segmen.ts`, `src/lib/bi/etl/segmen.test.ts`
- Modify: `src/lib/bi/etl/sumber.ts` (tambah `tr_pendaftaran`: `no_booking`, `pekerjaan`; `booking`: `no_booking`, `id_penghuni`), `src/lib/bi/etl/agregat.ts` (isi `pendapatan_sewa`), `src/lib/bi/etl/jalankan.ts` (panggil segmen di langkah `dim`)

**Interfaces:**
- Produces: `ALTER TABLE agg_bulanan ADD COLUMN pendapatan_sewa INTEGER NOT NULL DEFAULT 0`; `muatSegmen(k: KonteksEtl): Promise<{ masuk: number; gagal: number }>` mengisi `dim_tenant.customer_segment` dari `tr_pendaftaran.pekerjaan` lewat `booking.id_penghuni`; penghuni tanpa pendaftaran tetap `NULL`.

- [ ] **Step 1: Write the failing tests** (`dbUjiOps` + `dbUjiBi`): penghuni dengan pendaftaran `Mahasiswi` → `customer_segment = 'Mahasiswi'`; penghuni tanpa pendaftaran → `NULL`; `muatSegmen` dua kali tidak menggandakan baris; tidak ada teks `institusi`/`program_studi`/`asal_daerah` dari data uji di tabel BI mana pun; `agg_bulanan.pendapatan_sewa` terisi dari tagihan sewa dan `revpar = pendapatan_sewa / available_room_days`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/etl/segmen.test.ts src/lib/bi/etl/agregat.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi; migrasi BI diterapkan lewat `migrasiBi` yang sudah ada.
- [ ] **Step 4:** Ulangi Step 2 lalu `npm run test:bi`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): segmen penghuni dan pendapatan sewa agregat`.

---

### Task 3: Pertumbuhan dan dekomposisi

**Files:**
- Create: `src/lib/bi/evaluasi/pertumbuhan.ts`, `pertumbuhan.test.ts`

**Interfaces:**
- Produces: `AggBulan { bulan: string; pendapatan: number; pendapatanSewa: number; bebanOpex: number; noi: number; hariTerisi: number; hariTersedia: number }`; `MetrikYoY = 'pendapatan' | 'noi' | 'okupansi'`; `yoy(rows: AggBulan[], metrik: MetrikYoY): { bulan: string; nilai: number | null; tahunLalu: number | null; persen: number | null }[]` (bulan dibandingkan dengan bulan yang sama tahun sebelumnya; `persen null` bila tahun lalu 0 atau tidak ada); `cagr(awal: number, akhir: number, tahun: number): number | null` (`null` bila `awal <= 0` atau `tahun <= 0`); `cukupUntukYoY(rows: AggBulan[]): { cukup: boolean; bulanTerkumpul: number; dibutuhkan: 13 }`; `dekomposisiPendapatan(a: { hariTerisi: number; pendapatanSewa: number }, b: { hariTerisi: number; pendapatanSewa: number }): { volume: number; tarif: number; total: number } | null` (tarif per hari terisi `T = pendapatanSewa / hariTerisi`; `volume = (D1 − D0) × T0`, `tarif = (T1 − T0) × D1`, `total = volume + tarif`; `null` bila `D0` atau `D1` nol).

- [ ] **Step 1: Write the failing tests:** `yoy` Jan 2027 = 110, Jan 2026 = 100 → persen 10; tahun lalu 0 → `persen null`; bulan tanpa pasangan → `tahunLalu null`; `cagr(100, 121, 2)` = 0,10; `cagr(0, 100, 2)` → `null`; `cukupUntukYoY` dengan 12 bulan → `cukup false, bulanTerkumpul 12`, dengan 13 → `true`; dekomposisi: D0=100, T0=50 (pendapatan 5.000), D1=110, T1=55 (6.050) → `volume 500`, `tarif 550`, `total 1050`; `total` sama dengan selisih pendapatan; `D0 = 0` → `null`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/evaluasi/pertumbuhan.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi. `okupansi` = `hariTerisi / hariTersedia × 100`.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): pertumbuhan tahunan dan dekomposisi`.

---

### Task 4: Harga vs segmen dan kemauan membayar

**Files:**
- Create: `src/lib/bi/evaluasi/harga-segmen.ts`, `harga-segmen.test.ts`

**Interfaces:**
- Produces: `kurvaKemauanMembayar(budget: number[], hargaGrid: number[]): { harga: number; persen: number }[]` (persen = proporsi budget ≥ harga, 0–100; budget ≤ 0 atau bukan angka dibuang; daftar kosong → `[]`); `posisiHarga(harga: number, budget: number[], minSampel = 20): { n: number; cukup: boolean; persenMampu: number | null; medianBudget: number | null; selisihMedianPct: number | null }` (`selisihMedianPct = (harga − median) / median × 100`; bila `n < minSampel` maka `cukup false` dan tiga angka lainnya `null`); `bandingSegmen(rows: { segmen: string | null; pendapatanSewa: number; hariTerisi: number }[]): { segmen: string; tarifPerHari: number | null; hariTerisi: number; porsiPct: number }[]` (segmen `null` → "Tidak diketahui"; porsi = bagian dari total hari terisi).

- [ ] **Step 1: Write the failing tests:** budget [800.000, 900.000, 1.000.000, 1.200.000] pada harga 1.000.000 → `50`; budget 0 dan `NaN` dibuang; `posisiHarga` dengan 5 sampel → `cukup false` dan angka `null`; dengan 20 sampel seragam 900.000 dan harga 1.000.000 → `persenMampu 0`, `medianBudget 900000`, `selisihMedianPct` ≈ 11,11; `bandingSegmen`: dua segmen 60 dan 40 hari terisi → porsi 60 dan 40, jumlah 100; segmen `null` diberi nama "Tidak diketahui"; `hariTerisi 0` → `tarifPerHari null`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/evaluasi/harga-segmen.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): harga vs segmen dan kemauan membayar`.

---

### Task 5: Catatan peristiwa harga

**Files:**
- Create: `src/app/api/bi/peristiwa/route.ts`, `src/lib/bi/evaluasi/peristiwa.ts`, `peristiwa.test.ts`, `src/components/bi/evaluasi/FormPeristiwa.tsx`

**Interfaces:**
- Produces: `JENIS_PERISTIWA = ['renovasi', 'promosi', 'fasilitas', 'musim', 'lainnya'] as const`; `tambahPeristiwa(db: Client, p: { locationKey: number; tanggal: string; jenis: (typeof JENIS_PERISTIWA)[number]; catatan: string; oleh: string }): Promise<number>` (tanggal harus `YYYY-MM-DD` valid, catatan 1–300 karakter); `daftarPeristiwa(db: Client, locationKey: number): Promise<{ id: number; tanggal: string; jenis: string; catatan: string }[]>` (menurun menurut tanggal); `hapusPeristiwa(db: Client, id: number, oleh: string): Promise<void>`. Rute `GET ?lokasi=`, `POST`, `DELETE ?id=`, semua `requireBi`, `writeAudit` dengan `moduleId 'bi-peristiwa'`. Lokasi berstatus `rencana` ditolak.

- [ ] **Step 1: Write the failing tests** (`dbUjiBi`): tambah lalu daftar mengembalikan urutan menurun; tanggal `2026-13-40` ditolak; catatan kosong ditolak; jenis di luar daftar ditolak; hapus menghilangkan baris; lokasi B ditolak.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/evaluasi/peristiwa.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi, termasuk form kecil (tanggal, jenis, catatan) dan daftar yang dapat dihapus.
- [ ] **Step 4:** Ulangi Step 2, `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): catatan peristiwa harga`.

---

### Task 6: Elastisitas dan gerbang kecukupan

**Files:**
- Create: `src/lib/bi/evaluasi/elastisitas.ts`, `elastisitas.test.ts`

**Interfaces:**
- Produces: `ATURAN_BAWAAN = { minPerubahan: 3, jarakMinHari: 30, minProspekPerRentang: 20 }`; `RentangHarga { tipe: string; dari: string; sampai: string | null; harga: number; prospek: number; booking: number }` (satu baris per interval harga tier `'1'`, prospek = tahap `lead`, booking = tahap `booking`); `elastisitasBusur(p1: number, q1: number, p2: number, q2: number): number | null` (rumus titik tengah `((q2−q1)/((q1+q2)/2)) / ((p2−p1)/((p1+p2)/2))`; `null` bila `p1 === p2`, `q1 + q2 === 0`, atau `p1 + p2 === 0`); `periksaKecukupan(rentang: RentangHarga[], peristiwa: { tanggal: string }[], aturan = ATURAN_BAWAAN): { cukup: boolean; perubahanTerkumpul: number; perubahanDibutuhkan: number; kurangProspek: string[]; terganggu: string[] }` (per tipe: jumlah perubahan harga = jumlah rentang − 1 dengan jarak dari rentang sebelumnya ≥ `jarakMinHari`; rentang dengan `prospek < minProspekPerRentang` masuk `kurangProspek`; rentang yang tanggalnya memuat satu `peristiwa` masuk `terganggu` dan tidak dihitung); `elastisitasPerTipe(rentang: RentangHarga[]): { tipe: string; pasangan: { dari: RentangHarga; ke: RentangHarga; e: number | null }[]; median: number | null }[]` (Q = konversi `booking / prospek`; pasangan berurutan; rentang tanpa prospek menghasilkan `e null`); `tafsirElastisitas(e: number | null): 'elastis' | 'inelastis' | 'unitary' | 'tidak terdefinisi'` (|e| > 1, < 1, = 1).

- [ ] **Step 1: Write the failing tests:** `elastisitasBusur(1_000_000, 0.30, 1_100_000, 0.27)` ≈ −1,105 (toleransi 0,001); `p1 === p2` → `null`; `q1 = q2 = 0` → `null`; `periksaKecukupan` dengan tiga tipe-sama interval berjarak ≥30 hari (empat rentang), tiap rentang 25 prospek, tanpa peristiwa → `cukup true`; dua perubahan saja → `cukup false` dengan `perubahanTerkumpul 2`; satu rentang 10 prospek → masuk `kurangProspek` dan `cukup false`; peristiwa `2027-02-10` di dalam rentang → masuk `terganggu` dan tidak dihitung; perubahan berjarak 10 hari tidak dihitung; `elastisitasPerTipe` median dari tiga pasangan benar; `tafsirElastisitas(-1.2)` → `'elastis'`, `-0.5` → `'inelastis'`, `null` → `'tidak terdefinisi'`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/evaluasi/elastisitas.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): elastisitas dan gerbang kecukupan`.

---

### Task 7: Pembaca data dan halaman Evaluasi

**Files:**
- Create: `src/lib/bi/evaluasi/muat.ts`, `muat.test.ts`, `src/app/(bi)/bi/evaluasi/page.tsx`, `src/components/bi/evaluasi/TabPertumbuhan.tsx`, `TabHargaSegmen.tsx`, `TabElastisitas.tsx`
- Modify: `src/components/bi/BiShell.tsx` (tautan "Evaluasi")

**Interfaces:**
- Consumes: Task 1–6, `bacaPilihan`, `ambilLokasi`, `AreaLine`, `Bars`, `ChartCard`.
- Produces: `muatAgg(bi: Client, locationKey: number): Promise<AggBulan[]>`; `muatRentangHarga(bi: Client, locationKey: number): Promise<RentangHarga[]>` (interval `harga_kamar_riwayat` tier `'1'` dengan jumlah `fact_funnel` tahap `lead` dan `booking` yang `tanggal`-nya jatuh di interval dan `tipe_kamar` sama); `muatBudgetProspek(bi: Client, locationKey: number, hariTerakhir = 90, hariIni: string): Promise<{ budget: number[]; tanpaBudget: number }>`; `muatPendapatanSegmen(bi: Client, locationKey: number): Promise<{ segmen: string | null; pendapatanSewa: number; hariTerisi: number }[]>`. Halaman `/bi/evaluasi?lokasi=` dengan tiga tab: **Pertumbuhan** (grafik `AreaLine` bulan ini vs bulan sama tahun lalu, tabel YoY, kartu dekomposisi "naik karena kamar terisi vs karena tarif", pesan "belum cukup (terkumpul X dari 13 bulan)"); **Harga vs Segmen** (tabel per tipe: harga berlaku, persen calon penyewa yang mampu, selisih median, kurva kemauan membayar berlabel "estimasi niat", tabel segmen dari `bandingSegmen`); **Elastisitas** (bila gerbang lolos: tabel pasangan rentang dan median dengan tafsir; bila tidak: kemajuan "2 dari 3 perubahan harga terkumpul", daftar `kurangProspek` dan `terganggu`, plus kurva kemauan membayar sebagai pengganti; formulir `FormPeristiwa`). Semua tab memuat keterangan "korelasi bukan sebab-akibat". Lokasi `rencana` menampilkan keterangan rencana tanpa angka; mode gabungan hanya mengagregasi lokasi operasional.

- [ ] **Step 1: Write the failing test** (`dbUjiBi`): `muatRentangHarga` menghitung prospek dan booking per interval (dua interval harga, 3 dan 2 lead, 1 dan 1 booking); prospek di luar interval tidak ikut; `muatBudgetProspek` memisahkan budget valid dan `tanpaBudget` (budget NULL dan 0); `muatPendapatanSegmen` menjumlahkan per segmen dari `fact_rentals` dan `fact_occupancy`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/evaluasi/muat.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi pembaca dan halaman; jangan menghitung ulang statistik di komponen, pakai fungsi Task 3–6.
- [ ] **Step 4:** Ulangi Step 2, `npm run typecheck`, lalu buka `/bi/evaluasi` lewat `preview_start` dan periksa konsol tanpa galat serta tiga tab. Expected: PASS dan halaman tampil.
- [ ] **Step 5:** Commit `feat(bi): halaman evaluasi`.

---

### Task 8: E2E dan dokumentasi

**Files:**
- Create: `e2e/bi-evaluasi.spec.ts`
- Modify: `docs/CATATAN-TEKNIS.md` (bagian Evaluasi: definisi metrik, ambang kecukupan, batasan interpretasi)

- [ ] **Step 1: Write the failing e2e:** owner membuka `/bi/evaluasi`, tab Pertumbuhan menampilkan "belum cukup" pada database uji; tab Elastisitas menampilkan kemajuan kecukupan dan formulir peristiwa; menambah peristiwa membuatnya muncul di daftar; filter Properti B menampilkan keterangan rencana; admin dialihkan dari `/bi/evaluasi` ke `/dashboard`.
- [ ] **Step 2:** `npx playwright test e2e/bi-evaluasi.spec.ts`. Expected: FAIL sebelum Task 7 selesai, PASS sesudahnya.
- [ ] **Step 3:** Tulis dokumentasi.
- [ ] **Step 4:** `npm run typecheck`, `npm run test:bi`, `npx playwright test`. Expected: hijau.
- [ ] **Step 5:** Commit `test(bi): e2e evaluasi`.
