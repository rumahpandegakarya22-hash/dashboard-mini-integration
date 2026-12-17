# Business Analytics 2: Studi Kelayakan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modul `/bi/kelayakan`: menghitung kelayakan investasi bisnis apa pun (NPV, IRR, payback, ROI, tiga skenario, sensitivitas, Monte Carlo), dengan template "Reposisi kost premium" dan "Kosong".

**Architecture:** Mesin hitung murni di `src/lib/bi/kelayakan/` (arus kas bulanan → metrik → skenario → Monte Carlo berbenih), tanpa impor dari tabel atau kode kost. Skenario disimpan di tabel `skenario` (template `kelayakan`) dan hasilnya di `skenario_hasil`; server selalu menghitung ulang sebelum menyimpan, hasil dari klien tidak dipercaya.

**Tech Stack:** TypeScript, `node:test` via `tsx --test`, Next.js route handler, komponen chart yang ada (`AreaLine`, `Bars`).

**Spec:** `docs/superpowers/specs/2026-12-17-business-analytics-design.md` (bagian "Modul dan urutan kerja" butir 4). **Prasyarat:** rencana 1 selesai (`biDb`, `requireBi`, `bacaPilihan`, tabel `skenario`/`skenario_hasil`, `BiShell`).

## Global Constraints

- Akses Owner saja (`requireBi`, `guardBi`). Semua baris berlabel `scenario`; tidak pernah tercampur dengan `actual`.
- Mesin hitung tidak mengimpor `@/lib/dashboard/*`, `@/lib/kalkulator/*`, atau tabel kost. Sumber angka kost hanya lewat `ambilAngkaAwal` (Task 5), berupa salinan, bukan tautan.
- Batas: body 65.536 byte, 100 skenario, horizon 1–180 bulan, maksimum 50 item per daftar, iterasi Monte Carlo 100–20.000, diskonto dan pajak 0–100 persen, faktor skenario 0–5.
- Hasil tidak pernah `NaN` atau `Infinity`; nilai tak terdefinisi dikembalikan `null` dan ditampilkan "tidak terdefinisi".
- Penyederhanaan model yang ditampilkan di UI: pajak = persen × laba bulanan positif, tanpa penyusutan dan tanpa kompensasi rugi.
- Komit hanya ke branch `feat/bi`; tanpa push dan deploy.

## Review Focus

1. Template kosong (semua nominal 0) tidak membuat galat; hasil menampilkan "isi data".
2. Tidak ada tanda arus kas berubah (semua positif atau semua negatif): IRR dan payback `null`, bukan `NaN`.
3. Monte Carlo dengan `min = mode = maks`: semua iterasi sama dengan hasil deterministik.
4. Klien mengirim hasil palsu: server menyimpan hasil hitungan sendiri.
5. Non-owner memanggil `/api/bi/kelayakan`: ditolak.
6. Skenario tanpa lokasi vs terikat Properti B (rencana): keduanya valid, filter lokasi tidak menyembunyikan skenario tanpa lokasi.

---

## File Structure

| Berkas | Tanggung jawab |
|---|---|
| `src/lib/bi/kelayakan/tipe.ts` | Tipe input, skenario, hasil |
| `skema.ts` | Validasi dan batas input |
| `arus-kas.ts` | Bangun arus kas bulanan |
| `metrik.ts` | NPV, IRR, payback, ROI |
| `skenario.ts` | Tiga skenario dan sensitivitas |
| `monte-carlo.ts` | PRNG berbenih, sampling, ringkasan |
| `template.ts`, `angka-awal.ts` | Template dan salinan angka dari BI |
| `hitung.ts` | `hitungSemua(input)` gabungan (dipakai server dan klien) |
| `src/app/api/bi/kelayakan/route.ts` | Penyimpanan, hitung ulang di server |
| `src/app/(bi)/bi/kelayakan/page.tsx`, `src/components/bi/kelayakan/*` | UI |

---

### Task 1: Tipe, validasi, dan arus kas

**Files:**
- Create: `src/lib/bi/kelayakan/tipe.ts`, `skema.ts`, `arus-kas.ts`, `arus-kas.test.ts`, `skema.test.ts`

**Interfaces:**
- Produces:
  - `ItemModal { nama: string; nominal: number; bulan: number }`; `ItemPendapatan { nama: string; nilaiBulanan: number; pertumbuhanTahunanPct: number; mulaiBulan: number; rampUpBulan: number }`; `ItemBiaya { nama: string; nilaiBulanan: number; pertumbuhanTahunanPct: number; mulaiBulan: number; persenPendapatan: number }`.
  - `ParamSkenario { pendapatanX: number; biayaX: number; modalX: number; geserMulaiBulan: number }`; `NamaSkenario = 'optimistis' | 'dasar' | 'pesimistis'`.
  - `InputKelayakan { nama: string; horizonBulan: number; diskontoTahunanPct: number; pajakPersen: number; nilaiResidu: number; modal: ItemModal[]; pendapatan: ItemPendapatan[]; biaya: ItemBiaya[]; skenario: Record<NamaSkenario, ParamSkenario> }`.
  - `parseInput(raw: unknown): { ok: true; data: InputKelayakan } | { ok: false; error: string }` (menolak di luar batas Global Constraints, bukan angka hingga, atau daftar terlalu panjang).
  - `bangunArusKas(input: InputKelayakan, p: ParamSkenario): number[]` (indeks 0 = bulan 0, panjang `horizonBulan + 1`). Aturan: pendapatan item pada bulan `m ≥ mulai` = `nilaiBulanan × (1+g)^floor((m−mulai)/12) × min(1, (m−mulai+1)/rampUp)` (rampUp 0 = langsung penuh), mulai = `max(1, mulaiBulan + geserMulaiBulan)`; biaya = `nilai × tumbuh + persenPendapatan% × pendapatan bulan itu`; pajak = `pajakPersen% × max(0, pendapatan − biaya)`; arus = pendapatan × `pendapatanX` − biaya × `biayaX` − pajak − modal(`bulan`) × `modalX`; `nilaiResidu` ditambah di bulan terakhir.

- [ ] **Step 1: Write the failing tests.** `arus-kas.test.ts` (dasar: faktor 1, geser 0): satu pendapatan 100/bulan mulai 1, horizon 3, modal 250 di bulan 0 → `[-250, 100, 100, 100]`; ramp-up 2 bulan → bulan 1 = 50, bulan 2 = 100; pertumbuhan 12%: bulan 13 = 112 (bulan 1–12 = 100); biaya `persenPendapatan 10` → arus 90; pajak 25% di atas itu → 67,5; `nilaiResidu 500` hanya di bulan terakhir; `pendapatanX 0.5` menurunkan pendapatan separuh; `modalX 2` menggandakan modal; `geserMulaiBulan 1` menunda pendapatan satu bulan; input kosong (semua daftar kosong) → array nol sepanjang horizon + 1. `skema.test.ts`: `horizonBulan 0` ditolak; 51 item ditolak; `NaN` ditolak; input valid lolos.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/kelayakan/arus-kas.test.ts src/lib/bi/kelayakan/skema.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi sesuai Interfaces.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): arus kas studi kelayakan`.

---

### Task 2: Metrik NPV, IRR, payback, ROI

**Files:**
- Create: `src/lib/bi/kelayakan/metrik.ts`, `metrik.test.ts`

**Interfaces:**
- Produces: `diskontoBulanan(tahunanPct: number): number` (`(1+p/100)^(1/12) − 1`); `npv(arus: number[], rBulanan: number): number`; `irrBulanan(arus: number[]): number | null` (`null` bila tidak ada perubahan tanda; cari akar dengan bisection pada [−0,99; 10], toleransi 1e−9); `irrTahunan(arus: number[]): number | null` (`(1+irrBulanan)^12 − 1`); `paybackBulan(arus: number[]): number | null` (bulan kumulatif pertama ≥ 0, diinterpolasi linear di dalam bulan itu; `null` bila tidak tercapai); `roiPct(arus: number[]): number | null` (`(jumlah arus positif − jumlah arus negatif absolut) / jumlah arus negatif absolut × 100`; `null` bila tidak ada arus negatif).

- [ ] **Step 1: Write the failing tests:** `npv([-1000,300,300,300,300], 0.10)` ≈ −49,04 (toleransi 0,01); `diskontoBulanan(12)` ≈ 0,009489 (toleransi 1e−6); `irrBulanan([-1000,500,500,500])` ≈ 0,2338 (toleransi 1e−3); `irrBulanan([-100,110])` ≈ 0,10; `irrBulanan([100,100])` dan `irrBulanan([-100,-100])` → `null`; `paybackBulan([-1000,400,400,400])` = 2,5; `paybackBulan([-1000,100])` → `null`; `paybackBulan([0,0])` → `null`; `roiPct([-1000,600,600])` = 20; `roiPct([100,100])` → `null`; tidak ada hasil `NaN` untuk `[]`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/kelayakan/metrik.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi sesuai Interfaces.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): metrik kelayakan`.

---

### Task 3: Skenario dan sensitivitas

**Files:**
- Create: `src/lib/bi/kelayakan/skenario.ts`, `skenario.test.ts`

**Interfaces:**
- Consumes: `bangunArusKas`, `npv`, `irrTahunan`, `paybackBulan`, `roiPct`, `diskontoBulanan` (Task 1–2).
- Produces: `SKENARIO_BAWAAN: Record<NamaSkenario, ParamSkenario>` (dasar 1/1/1/0, optimistis 1,1/0,95/0,95/0, pesimistis 0,85/1,1/1,15/1; angka awal pilihan rencana dan bisa diubah di UI); `MetrikSkenario { npv: number; irrTahunan: number | null; paybackBulan: number | null; roiPct: number | null; arus: number[]; kumulatif: number[] }`; `hitungSkenario(input: InputKelayakan, nama: NamaSkenario): MetrikSkenario`; `SensitivitasBaris { variabel: 'pendapatan' | 'biaya' | 'modal' | 'diskonto'; npvRendah: number; npvTinggi: number }`; `hitungSensitivitas(input: InputKelayakan, deltaPct = 20): SensitivitasBaris[]` (±`deltaPct` persen pada faktor variabel itu dari skenario dasar, diskonto ±`deltaPct`% relatif; diurutkan menurun menurut `|npvTinggi − npvRendah|`).

- [ ] **Step 1: Write the failing tests:** pada input uji (modal 1000 di bulan 0, pendapatan 100/bulan, horizon 24, diskonto 12): NPV optimistis > dasar > pesimistis; `hitungSkenario` dasar sama dengan `npv(bangunArusKas(input, dasar))`; sensitivitas mengembalikan empat baris dan baris pertama memiliki rentang terbesar; untuk setiap baris `npvRendah <= npvTinggi` (termasuk biaya, yang NPV-nya naik saat faktor turun); `kumulatif[i]` = jumlah `arus[0..i]`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/kelayakan/skenario.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi; `npvRendah`/`npvTinggi` adalah nilai minimum dan maksimum dari dua sisi perubahan.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): skenario dan sensitivitas`.

---

### Task 4: Monte Carlo

**Files:**
- Create: `src/lib/bi/kelayakan/monte-carlo.ts`, `monte-carlo.test.ts`

**Interfaces:**
- Produces: `buatAcak(seed: number): () => number` (mulberry32, nilai [0,1)); `SpekVariabel { variabel: 'pendapatanX' | 'biayaX' | 'modalX' | 'geserMulaiBulan'; jenis: 'segitiga' | 'seragam'; min: number; mode: number; maks: number }`; `HasilMC { iterasi: number; npv: { rata: number; p5: number; p50: number; p95: number; min: number; maks: number }; probNpvNegatif: number; irrTahunan: { p5: number | null; p50: number | null; p95: number | null; tidakTerdefinisi: number }; paybackBulan: { p50: number | null; tidakTercapai: number }; histogram: { dari: number; sampai: number; jumlah: number }[] }` (20 kelas, rentang min–maks NPV); `jalankanMonteCarlo(input: InputKelayakan, spek: SpekVariabel[], o: { iterasi: number; seed: number }): HasilMC`. Tiap iterasi: ambil parameter skenario `dasar`, ganti variabel yang punya spek dengan sampel, hitung arus kas dan metrik. `iterasi` dijepit ke 100–20.000. `tidakTerdefinisi` dan `tidakTercapai` berupa proporsi 0–1.

- [ ] **Step 1: Write the failing tests:** seed sama → hasil identik (deep equal); seed berbeda → `npv.rata` berbeda; `segitiga(0,5,10)` rata-rata 20.000 sampel dalam 5 ± 0,1 dan semua sampel di [0,10]; spek `min = mode = maks` → `npv.p5 === npv.p95` dan sama dengan NPV deterministik; `probNpvNegatif` = 1 bila NPV deterministik negatif dan spek degenerate; urutan `p5 <= p50 <= p95`; jumlah histogram = `iterasi`; `iterasi: 5` dijepit menjadi 100; tanpa spek sama sekali tetap berjalan (semua iterasi sama dengan dasar).
- [ ] **Step 2:** `npx tsx --test src/lib/bi/kelayakan/monte-carlo.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi; sampel segitiga dengan invers CDF; persentil dengan interpolasi linear pada data terurut.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): simulasi Monte Carlo`.

---

### Task 5: Template, angka awal dari BI, hitung gabungan

**Files:**
- Create: `src/lib/bi/kelayakan/template.ts`, `angka-awal.ts`, `hitung.ts`, `template.test.ts`, `angka-awal.test.ts`

**Interfaces:**
- Consumes: `biDb`-style `Client`, tabel `agg_bulanan`, `dim_room`, `harga_kamar_riwayat` (rencana 1).
- Produces: `TEMPLATE: Record<'kosong' | 'reposisi_kost', InputKelayakan>`: semua nominal 0; `reposisi_kost` berisi modal "Renovasi kamar", "Perabot dan fasilitas", "Perizinan dan lain-lain"; pendapatan "Sewa kamar premium" (`rampUpBulan 6`); biaya "Listrik dan air", "Kebersihan dan perawatan", "Gaji dan operasional", "Pemasaran" (`persenPendapatan` 0); `horizonBulan 60`, `diskontoTahunanPct 12` (angka awal pilihan rencana, diberi catatan "ganti sesuai biaya modal Anda"); `AngkaAwal { jumlahKamar: number; hargaRata: number | null; pendapatanBulanan: number; bebanBulanan: number; okupansiPct: number | null; bulanDipakai: number }`; `ambilAngkaAwal(bi: Client, locationKey: number): Promise<AngkaAwal | null>` (rata-rata hingga 12 bulan `actual` terakhir dari `agg_bulanan`; `null` bila lokasi berstatus `rencana` atau tidak ada baris); `terapkanAngkaAwal(input: InputKelayakan, a: AngkaAwal): InputKelayakan` (menambah satu item pendapatan "Pendapatan sewa saat ini (salinan data)" dan satu item biaya "Biaya operasional saat ini (salinan data)", `mulaiBulan 1`; tidak mengubah item lain); `HasilKelayakan { skenario: Record<NamaSkenario, MetrikSkenario>; sensitivitas: SensitivitasBaris[]; monteCarlo: HasilMC | null }`; `hitungSemua(input: InputKelayakan, spekMc: SpekVariabel[], o: { iterasi: number; seed: number }): HasilKelayakan` (`monteCarlo null` bila `spekMc` kosong).

- [ ] **Step 1: Write the failing tests:** `template kosong menghasilkan arus nol dan metrik null tanpa NaN` (lewat `hitungSemua`); semua template lolos `parseInput`; `ambilAngkaAwal` mengembalikan `null` untuk lokasi B (status rencana) dan angka rata-rata benar untuk A (sisipkan tiga baris `agg_bulanan`); `terapkanAngkaAwal` tidak mengubah daftar modal dan menambah tepat satu item per daftar.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/kelayakan/template.test.ts src/lib/bi/kelayakan/angka-awal.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Ulangi Step 2. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): template dan angka awal kelayakan`.

---

### Task 6: Penyimpanan dan API

**Files:**
- Create: `src/app/api/bi/kelayakan/route.ts`, `src/lib/bi/kelayakan/simpan.ts`, `src/lib/bi/kelayakan/simpan.test.ts`

**Interfaces:**
- Consumes: `requireBi`, `biDb`, `parseInput`, `hitungSemua`, `ambilAngkaAwal`, `bacaPilihan`.
- Produces: `simpanSkenario(db: Client, p: { id?: number; nama: string; locationKey: number | null; input: InputKelayakan; spekMc: SpekVariabel[]; oleh: string }): Promise<{ id: number; versi: number; hasil: HasilKelayakan }>` (hitung ulang di server dengan `seed` tetap = `id` atau waktu pertama dibuat, simpan `input` JSON di `skenario` template `kelayakan` dan hasil di `skenario_hasil`; update menaikkan `versi`); `daftarSkenario(db: Client, locationKey: number | null): Promise<{ id: number; nama: string; locationKey: number | null; versi: number; diubahPada: string; hasil: HasilKelayakan | null }[]>` (skenario tanpa lokasi selalu ikut); `hapusSkenario(db: Client, id: number, oleh: string): Promise<void>` (hapus lunak: `dihapus_pada`). Rute: `GET ?lokasi=` daftar, `POST` buat, `PUT` ubah atau `{id, hapus: true}`, `POST ?angka-awal=<location_id>` mengembalikan `AngkaAwal | null`. Semua dibungkus `requireBi`, batas body 65.536 byte, maksimum 100 skenario aktif, `writeAudit` dengan `moduleId 'bi-kelayakan'`.

- [ ] **Step 1: Write the failing tests** (`dbUjiBi`): `simpanSkenario menghitung ulang dan mengabaikan hasil dari luar` (fungsi tidak menerima hasil; periksa `skenario_hasil.hasil` sama dengan `hitungSemua`); `update menaikkan versi dan menambah baris hasil`; `hapus lunak menyembunyikan dari daftar`; `daftarSkenario(1)` memuat skenario berlokasi A dan skenario tanpa lokasi, tidak memuat berlokasi B; `skenario ke-101 ditolak`; `label baris skenario selalu 'scenario'`.
- [ ] **Step 2:** `npx tsx --test src/lib/bi/kelayakan/simpan.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi; rute mengikuti pola `src/app/api/bi/kalkulator/route.ts` dari rencana 1 (bacaBody dengan batas ukuran, pesan galat Indonesia).
- [ ] **Step 4:** Ulangi Step 2, lalu `npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(bi): penyimpanan dan API kelayakan`.

---

### Task 7: Antarmuka Studi Kelayakan

**Files:**
- Create: `src/app/(bi)/bi/kelayakan/page.tsx`, `src/components/bi/kelayakan/KelayakanBisnis.tsx`, `FormInput.tsx`, `HasilKelayakan.tsx`, `Tornado.tsx`, `BandingSkenario.tsx`
- Modify: `src/components/bi/BiShell.tsx` (tautan "Studi Kelayakan")

**Interfaces:**
- Consumes: `hitungSemua` (dipanggil di klien untuk pratinjau langsung), API Task 6, `AreaLine`, `Bars`, `ChartCard`.
- Produces: daftar skenario di samping editor (pola `KalkulatorBisnis`); tombol "Buat dari template" (Kosong/Reposisi kost premium); tombol "Isi angka awal dari data" (aktif hanya untuk lokasi operasional; menampilkan salinan dan menandainya sebagai salinan); `FormInput` untuk modal, pendapatan, biaya, parameter umum, tiga skenario, dan spesifikasi Monte Carlo (jenis, min, mode, maks); `HasilKelayakan`: kartu NPV, IRR, payback, ROI per skenario, grafik arus kas kumulatif (`AreaLine`), histogram NPV Monte Carlo (`Bars`), `Tornado`, dan keterangan model ("pajak disederhanakan, tanpa penyusutan"); `BandingSkenario` membandingkan dua skenario tersimpan. Nilai `null` tampil "tidak terdefinisi"; template kosong menampilkan "Isi data untuk melihat hasil". Hasil yang ditampilkan setelah simpan berasal dari respons server.

- [ ] **Step 1: Write the failing test** (komponen ringan murni): `src/components/bi/kelayakan/format.test.ts` untuk `teksMetrik(v: number | null, jenis: 'rp' | 'persen' | 'bulan'): string`: `null` → `'tidak terdefinisi'`, `-49.04` rupiah → mengandung `'-'` dan `'49'`, `2.5` bulan → `'2,5 bulan'`.
- [ ] **Step 2:** `npx tsx --test src/components/bi/kelayakan/format.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implementasi `format.ts` dan seluruh komponen; ikuti gaya kartu `HasilKalkulator.tsx` (`KartuHasil`) dan token tema dashboard.
- [ ] **Step 4:** Ulangi Step 2, `npm run typecheck`, lalu buka `/bi/kelayakan` lewat `preview_start` dan periksa konsol tanpa galat. Expected: PASS dan halaman tampil.
- [ ] **Step 5:** Commit `feat(bi): antarmuka studi kelayakan`.

---

### Task 8: E2E dan dokumentasi

**Files:**
- Create: `e2e/bi-kelayakan.spec.ts`
- Modify: `docs/CATATAN-TEKNIS.md` (bagian Studi Kelayakan: model, batas, penyederhanaan pajak)

- [ ] **Step 1: Write the failing e2e:** owner membuat skenario dari template Reposisi, mengisi satu modal (Renovasi 100.000.000) dan satu pendapatan (10.000.000/bulan), melihat NPV dan payback muncul, menyimpan, memuat ulang dan skenario tetap ada; template Kosong menampilkan "Isi data untuk melihat hasil"; admin memanggil `GET /api/bi/kelayakan` ditolak.
- [ ] **Step 2:** `npx playwright test e2e/bi-kelayakan.spec.ts`. Expected: FAIL sebelum Task 7 selesai, PASS sesudahnya.
- [ ] **Step 3:** Tulis dokumentasi.
- [ ] **Step 4:** `npm run typecheck`, `npm run test:bi`, `npx playwright test`. Expected: hijau.
- [ ] **Step 5:** Commit `test(bi): e2e studi kelayakan`.
