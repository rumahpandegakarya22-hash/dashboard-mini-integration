# Tipe Kamar dengan Harga Sendiri Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tipe kamar menjadi tabel master dengan harga, fasilitas, dan luas sendiri. Kamar merujuk satu tipe, dan harga hanya disimpan di tipe.

**Architecture:** Tabel `tipe_kamar` baru. `kamar.tipe_id` jadi sumber utama. Kolom teks `kamar.tipe_kamar` dan `harga_*` di `kamar` tetap ada sampai semua pembaca pindah. Migrasi bertahap di `db/migrasi/007` dan `008`. Harga invoice tetap snapshot per invoice, jadi tagihan lama tidak berubah.

**Tech Stack:** Next.js 16, React 19, TypeScript, Turso (libSQL), `tsx --test` (node:test).

**Spec:** [docs/superpowers/specs/2026-12-21-tipe-kamar-design.md](../specs/2026-12-21-tipe-kamar-design.md)

## Global Constraints

- Harga tipe disimpan sekali, di `tipe_kamar`. Tidak ada override harga per kamar.
- Enam tarif memakai nama kolom yang sama dengan `kamar`: `harga_bulan`, `harga_2bulan`, `harga_3bulan`, `harga_6bulan`, `harga_9bulan`, `harga_tahun`.
- DP = 50% dari `harga_bulan`, dihitung saat preview, tidak disimpan.
- Hanya role `owner` yang boleh mengubah tipe dan harga (`requireOwner`).
- Setiap perubahan tipe atau harga menghapus cache Redis `master:rooms`, `master:invoice-sewa`, `master:invoice-dp`.
- Migrasi Turso wajib didahului backup. Uji dulu di salinan data.

## Review Focus

- Nama tipe beda huruf besar atau spasi (`"Tipe A "` vs `"Tipe A"`): harus dianggap satu tipe, bukan dua baris.
- Ganti nama tipe yang dipakai kamar: kolom teks `kamar.tipe_kamar` harus ikut berubah, kalau tidak, pembaca nama akan salah.
- Hapus tipe yang masih dipakai kamar: harus ditolak dengan pesan jelas, bukan menghapus diam-diam.
- Kamar tanpa tipe (`tipe_id` NULL) di dropdown dan invoice: harus tetap tampil dan tidak error.
- Satu tipe lama dengan harga beda antar kamar: migrasi harus berhenti dan melaporkan, bukan memilih baris pertama tanpa peringatan.

Setiap baris ini punya test di task pemiliknya (lihat Task 1, 3, 4, 5).

---

## File Map

- Create: `db/migrasi/007_tipe_kamar.sql` (tabel dan isi data)
- Create: `db/migrasi/008_tipe_kamar_log.sql` (log harga per tipe)
- Create: `src/lib/tipe-kamar/db.ts` (akses data tipe)
- Create: `src/lib/tipe-kamar/susun.ts` (fungsi murni: kelompokkan tarif, cek konsistensi)
- Create: `src/lib/tipe-kamar/susun.test.ts`
- Create: `src/lib/db/migrasi-tipe-kamar.test.ts`
- Create: `src/app/api/ops/admin/tipe-kamar/route.ts` (GET, POST, PATCH, DELETE)
- Modify: `src/lib/master.ts:322-337` (baca tarif dari `tipe_kamar`)
- Modify: `src/app/api/ops/admin/kamar/route.ts` (ganti pembacaan dan penulisan ke `tipe_id`)
- Modify: `src/lib/modules/handlers/pembayaran-sewa-preview.ts:60-63` (baca `harga_bulan` dari tipe)
- Modify: `src/lib/dashboard/compute.ts`, `src/lib/bi/etl/harga.ts`, `src/lib/bi/etl/sumber.ts` (baca harga dari tipe)
- Modify: `src/components/KamarHargaPanel.tsx` (form tipe, kelola tipe)
- Modify: halaman admin kamar (`src/app/(ops)/ops/admin/kamar/page.tsx`) untuk dropdown tipe per kamar

---

### Task 1: Migrasi tabel `tipe_kamar` dan isi dari data lama

**Files:**
- Create: `db/migrasi/007_tipe_kamar.sql`
- Test: `src/lib/db/migrasi-tipe-kamar.test.ts`

**Interfaces:**
- Consumes: baseline (`kamar` dengan kolom `tipe_kamar` dan `harga_*`).
- Produces: tabel `tipe_kamar(id, nama UNIQUE, harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun, luas_m2, fasilitas)`; kolom `kamar.tipe_id` (nullable, FK ke `tipe_kamar.id`).

- [ ] **Step 1: Tulis test yang gagal**

Test di `migrasi-tipe-kamar.test.ts`. Pola sama dengan `migrasi.test.ts`: `createClient({ url: ':memory:' })`, jalankan baseline, isi beberapa baris `kamar`, lalu jalankan `007_tipe_kamar.sql`.

Nama test dan assert:
- `'isi tipe dari kamar: satu baris per tipe, nama dirapikan'` — kamar `"Tipe A "` dan `"Tipe A"` menghasilkan satu baris `tipe_kamar` dengan nama `"Tipe A"`; `kamar.tipe_id` terisi untuk keduanya.
- `'kamar tanpa tipe tetap NULL tipe_id'` — `tipe_kamar` kosong atau NULL → `tipe_id IS NULL`.
- `'tipe dengan harga beda antar kamar: migrasi gagal dengan pesan jelas'` — `expect` error yang menyebut nama tipe.
- `'jumlah kamar per tipe sama sebelum dan sesudah'`.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx tsx --test src/lib/db/migrasi-tipe-kamar.test.ts`
Expected: FAIL, karena file migrasi belum ada.

- [ ] **Step 3: Tulis migrasi `007_tipe_kamar.sql`**

Urutan dalam file:
1. `CREATE TABLE tipe_kamar (...)` dengan kolom di atas dan `nama TEXT NOT NULL UNIQUE`.
2. `INSERT INTO tipe_kamar (nama, harga_bulan, ...) SELECT DISTINCT TRIM(tipe_kamar), ... FROM kamar WHERE TRIM(COALESCE(tipe_kamar,'')) != ''`, ambil harga dari baris pertama tiap tipe (`MIN(no_kamar)`).
3. `ALTER TABLE kamar ADD COLUMN tipe_id INTEGER REFERENCES tipe_kamar(id)`.
4. `UPDATE kamar SET tipe_id = (SELECT id FROM tipe_kamar WHERE nama = TRIM(kamar.tipe_kamar))`.
5. Pemeriksaan harga beda: jika ada tipe yang `COUNT(DISTINCT harga_bulan) > 1`, jalankan `SELECT RAISE(ABORT, '...')` agar migrasi berhenti. Ini satu-satunya cara SQLite menghentikan migrasi dari dalam SQL.

Catatan: `TRIM` dipakai karena `master.ts` juga melakukan `trim`. Cara ini menyatukan `"Tipe A "` dan `"Tipe A"`.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npx tsx --test src/lib/db/migrasi-tipe-kamar.test.ts`
Expected: PASS semua.

- [ ] **Step 5: Commit**

```bash
git add db/migrasi/007_tipe_kamar.sql src/lib/db/migrasi-tipe-kamar.test.ts
git commit -m "feat(tipe-kamar): migrasi tabel tipe_kamar dan isi dari data kamar"
```

---

### Task 2: Log harga per tipe (migrasi 008)

**Files:**
- Create: `db/migrasi/008_tipe_kamar_log.sql`
- Test: `src/lib/db/migrasi-tipe-kamar.test.ts` (tambahkan test)

**Interfaces:**
- Consumes: `kamar_harga_log` dan trigger `trg_kamar_harga_log` dari migrasi 006.
- Produces: `kamar_harga_log` dengan kolom `no_kamar` boleh NULL dan kolom `tipe_id`; trigger `trg_tipe_kamar_harga_log` pada `tipe_kamar`.

> Koreksi terhadap desain: di desain tertulis log "tanpa no_kamar". Tabel yang ada punya `no_kamar INTEGER NOT NULL`, jadi tabel harus dibangun ulang agar log per tipe bisa masuk. Ini keputusan teknis saya, bukan perubahan arah.

- [ ] **Step 1: Tulis test yang gagal**

Nama test:
- `'ubah harga tipe menulis enam baris log dengan tipe_id'` — ubah `harga_bulan` tipe, log bertambah satu baris untuk tier '1'.
- `'log lama dari migrasi 006 tetap utuh setelah rebuild'` — jumlah baris sebelum dan sesudah sama.
- `'log tetap tidak bisa diubah atau dihapus'` — UPDATE dan DELETE melempar error.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx tsx --test src/lib/db/migrasi-tipe-kamar.test.ts`
Expected: FAIL.

- [ ] **Step 3: Tulis migrasi `008_tipe_kamar_log.sql`**

Urutan:
1. Buat `kamar_harga_log_baru` dengan kolom sama, plus `tipe_id INTEGER`, dan `no_kamar INTEGER` (nullable). Tier dan CHECK tetap sama.
2. `INSERT ... SELECT` dari tabel lama.
3. `DROP TABLE kamar_harga_log` (ini juga menghapus index dan trigger lama), lalu `ALTER TABLE kamar_harga_log_baru RENAME TO kamar_harga_log`.
4. Buat ulang index `idx_kamar_harga_log_tipe`, dan dua trigger immutability (`no_update`, `no_delete`), karena keduanya ikut hilang.
5. Hapus trigger `trg_kamar_harga_log` pada `kamar`. Kolom `harga_*` di `kamar` tidak lagi ditulis setelah Task 5, jadi trigger lama tidak punya fungsi.
6. Buat `trg_tipe_kamar_harga_log AFTER UPDATE OF harga_bulan, ... ON tipe_kamar`, dengan pola yang sama dengan migrasi 006 (enam `INSERT ... SELECT ... WHERE OLD.x IS NOT NEW.x`), mengisi `tipe_id = NEW.id`, `tipe_kamar = NEW.nama`, `no_kamar = NULL`.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npx tsx --test src/lib/db/migrasi-tipe-kamar.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add db/migrasi/008_tipe_kamar_log.sql src/lib/db/migrasi-tipe-kamar.test.ts
git commit -m "feat(tipe-kamar): log harga per tipe, rebuild kamar_harga_log"
```

---

### Task 3: Fungsi murni untuk tarif dan nama tipe

**Files:**
- Create: `src/lib/tipe-kamar/susun.ts`
- Test: `src/lib/tipe-kamar/susun.test.ts`

**Interfaces:**
- Consumes: none.
- Produces:
  - `normalisasiNamaTipe(nama: string): string` — trim dan spasi berlebih jadi satu.
  - `DURASI_TARIF: { bulan: number; kolom: string }[]` — enam pasangan, sama dengan `DURASI_TIER` di `master.ts`. Pindahkan ke sini dan biarkan `master.ts` mengimpornya.
  - `validasiTarif(input: Record<string, unknown>): { ok: true; nilai: Record<string, number> } | { ok: false; error: string }` — `harga_bulan` harus lebih dari 0, nilai tidak boleh negatif, dan tidak boleh di atas 1.000.000.000.

- [ ] **Step 1: Tulis test yang gagal**

Nama test:
- `'normalisasi nama: spasi di ujung dan di tengah dirapikan'` — `"  Tipe   A "` → `"Tipe A"`.
- `'validasi menolak harga_bulan 0'` — pesan menyebut "lebih dari 0".
- `'validasi menolak nilai negatif dan nilai tidak masuk akal'`.
- `'validasi menerima enam tarif lengkap dan mengembalikan angka bulat'`.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx tsx --test src/lib/tipe-kamar/susun.test.ts`
Expected: FAIL, modul belum ada.

- [ ] **Step 3: Implementasi**

Ikuti signature di atas. Aturan validasi sama dengan `PATCH` di `src/app/api/ops/admin/kamar/route.ts:87-102`. Pindahkan logikanya ke sini, jangan salin.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npx tsx --test src/lib/tipe-kamar/susun.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tipe-kamar/susun.ts src/lib/tipe-kamar/susun.test.ts
git commit -m "feat(tipe-kamar): fungsi murni normalisasi nama dan validasi tarif"
```

---

### Task 4: Akses data tipe kamar

**Files:**
- Create: `src/lib/tipe-kamar/db.ts`
- Test: `src/lib/tipe-kamar/db.test.ts` (pola: `:memory:` seperti `migrasi.test.ts`)

**Interfaces:**
- Consumes: `normalisasiNamaTipe`, `validasiTarif`, `DURASI_TARIF` dari Task 3; tabel dari Task 1 dan 2.
- Produces:
  - `type TipeKamar = { id: number; nama: string; hargaBulan: number; harga2bulan: number; harga3bulan: number; harga6bulan: number; harga9bulan: number; hargaTahun: number; luasM2: number | null; fasilitas: string | null; jumlahKamar: number }`
  - `listTipe(db: Client): Promise<TipeKamar[]>`
  - `buatTipe(db: Client, input: { nama: string; ... }): Promise<{ ok: true; id: number } | { ok: false; error: string }>`
  - `ubahTipe(db: Client, id: number, input: {...}): Promise<{ ok: true; kamarTerdampak: number } | { ok: false; error: string }>` — jika nama berubah, `kamar.tipe_kamar` ikut diperbarui dalam transaksi yang sama.
  - `hapusTipe(db: Client, id: number): Promise<{ ok: true } | { ok: false; error: string }>` — tolak jika `jumlahKamar > 0`.

- [ ] **Step 1: Tulis test yang gagal**

Nama test:
- `'ubah nama tipe ikut mengubah kamar.tipe_kamar'`.
- `'hapus tipe yang masih dipakai ditolak dengan pesan jelas'`.
- `'hapus tipe kosong berhasil'`.
- `'nama ganda (setelah normalisasi) ditolak'` — `"Tipe A"` dan `"Tipe  A "` tidak boleh dua-duanya ada.
- `'listTipe menghitung jumlah kamar per tipe'`.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx tsx --test src/lib/tipe-kamar/db.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Gunakan `db.batch` atau transaksi untuk `ubahTipe` (update tipe dan kamar). Selalu pakai parameter `?` untuk nilai.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npx tsx --test src/lib/tipe-kamar/db.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tipe-kamar/db.ts src/lib/tipe-kamar/db.test.ts
git commit -m "feat(tipe-kamar): akses data tipe (list, buat, ubah, hapus)"
```

---

### Task 5: Pindahkan pembacaan dan penulisan harga ke tipe

**Files:**
- Modify: `src/lib/master.ts:296-337` (ganti `DURASI_TIER` dengan impor dari `susun.ts`; `fetchInvoiceSewaMasterUncached` baca dari `tipe_kamar` lewat `tipe_id`)
- Modify: `src/app/api/ops/admin/kamar/route.ts` (GET dan PATCH memakai `tipe_kamar` dan `tipe_id`, bukan `WHERE tipe_kamar = ?` ke banyak baris)
- Test: `src/lib/tipe-kamar/susun.test.ts` (tambah test pemetaan)

**Interfaces:**
- Consumes: `DURASI_TARIF`, `listTipe`, `ubahTipe` dari Task 3 dan 4.
- Produces: `PATCH /api/ops/admin/kamar` menerima `{ tipeId, ...tarif }`. Respons tetap `{ ok, tipe, kamarTerdampak, dp }`.

- [ ] **Step 1: Tulis test yang gagal**

Nama test:
- `'master invoice: tarif diambil dari tipe, bukan dari baris kamar pertama'`.
- `'kamar tanpa tipe_id tidak ikut daftar tarif'`.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx tsx --test src/lib/tipe-kamar/susun.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

- `fetchInvoiceSewaMasterUncached`: `SELECT no_kamar, t.nama, t.harga_bulan, ... FROM kamar k JOIN tipe_kamar t ON t.id = k.tipe_id`. Blok `if (harga[tipe]) continue` bisa dihapus karena tarif sudah satu per tipe.
- PATCH kamar: panggil `ubahTipe`, bukan UPDATE ke semua kamar. Redis tetap dihapus.
- Pertahankan urutan validasi: tarif divalidasi dulu, baru tulis.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npx tsx --test src/lib/tipe-kamar/susun.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/master.ts src/app/api/ops/admin/kamar/route.ts src/lib/tipe-kamar/susun.test.ts src/lib/tipe-kamar/susun.ts
git commit -m "feat(tipe-kamar): master invoice dan API harga membaca dari tipe_kamar"
```

---

### Task 6: API tipe kamar (buat, ubah, hapus)

**Files:**
- Create: `src/app/api/ops/admin/tipe-kamar/route.ts`

**Interfaces:**
- Consumes: `listTipe`, `buatTipe`, `ubahTipe`, `hapusTipe` dari Task 4; `requireOwner` (salin pola dari route kamar, atau pindahkan ke helper bersama).
- Produces: `GET` (daftar), `POST` (buat), `PATCH` (ubah, lewat `id`), `DELETE` (hapus, lewat `id`). Semua menulis audit dengan `writeAudit` dan menghapus cache Redis yang sama dengan Task 5.

- [ ] **Step 1: Tulis test yang gagal**

Route dites lewat e2e (Task 8). Untuk sekarang, pastikan fungsi di Task 4 sudah lulus, lalu tulis e2e spec kosong yang gagal: `e2e/tipe-kamar.spec.ts` dengan test `'owner bisa buat tipe lalu melihatnya di daftar'`.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx playwright test e2e/tipe-kamar.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Validasi body dengan `validasiTarif` dan `normalisasiNamaTipe`. Balas 400 untuk input salah, 403 untuk non-owner, 404 untuk id tidak ada, 409 untuk nama ganda, dan 409 untuk hapus tipe yang masih dipakai.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npx playwright test e2e/tipe-kamar.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/ops/admin/tipe-kamar/route.ts e2e/tipe-kamar.spec.ts
git commit -m "feat(tipe-kamar): API buat, ubah, dan hapus tipe"
```

---

### Task 7: Pembaca lain pindah ke tipe

**Files:**
- Modify: `src/lib/modules/handlers/pembayaran-sewa-preview.ts:60-63` (`harga_bulan` dari `tipe_kamar` lewat `tipe_id`)
- Modify: `src/lib/dashboard/compute.ts`, `src/lib/bi/etl/harga.ts`, `src/lib/bi/etl/sumber.ts` (ganti pembacaan `harga_*` di `kamar`)
- Test: tiap file punya test yang sudah ada (`src/lib/bi/etl/harga.test.ts`, `src/lib/bi/etl/sumber` lewat tests terkait). Tambah satu test per file bila belum ada.

**Interfaces:**
- Consumes: `kamar.tipe_id` dan tabel `tipe_kamar` dari Task 1.
- Produces: tidak ada API baru.

- [ ] **Step 1: Tulis test yang gagal**

Untuk setiap file, tambah test yang memastikan harga dibaca dari tipe: ubah `harga_bulan` di tipe, lalu hasil preview atau agregat berubah.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx tsx --test src/lib/bi/etl/harga.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Ganti setiap `SELECT ... harga_* FROM kamar` menjadi join ke `tipe_kamar`. Nama kolom tipe tetap pakai `tipe_kamar` teks dari `kamar` jika hanya butuh nama.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npm test`
Expected: PASS untuk seluruh test unit.

- [ ] **Step 5: Commit**

```bash
git add src/lib/modules/handlers/pembayaran-sewa-preview.ts src/lib/dashboard/compute.ts src/lib/bi/etl/harga.ts src/lib/bi/etl/sumber.ts
git commit -m "feat(tipe-kamar): preview, dashboard, dan BI membaca harga dari tipe"
```

---

### Task 8: UI kelola tipe dan dropdown tipe per kamar

**Files:**
- Modify: `src/components/KamarHargaPanel.tsx` (daftar tipe, form tambah, form ubah, tombol hapus)
- Modify: `src/app/(ops)/ops/admin/kamar/page.tsx` (dropdown tipe per kamar, kirim `tipeId`)

**Interfaces:**
- Consumes: `GET`, `POST`, `PATCH`, `DELETE` dari Task 6.
- Produces: tampilan UI. Tidak ada API baru.

- [ ] **Step 1: Tulis e2e yang gagal**

`e2e/tipe-kamar.spec.ts`: test `'owner mengubah harga tipe dan kamar memakai harga baru'` dan `'hapus tipe yang masih dipakai menampilkan pesan error'`.

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `npx playwright test e2e/tipe-kamar.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implementasi**

Gunakan komponen yang sudah dipakai di halaman admin. Tampilkan pesan error dari server apa adanya (sudah dalam bahasa Indonesia).

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `npx playwright test e2e/tipe-kamar.spec.ts`
Expected: PASS. Verifikasi visual dengan `preview_start` dan screenshot.

- [ ] **Step 5: Commit**

```bash
git add src/components/KamarHargaPanel.tsx "src/app/(ops)/ops/admin/kamar/page.tsx" e2e/tipe-kamar.spec.ts
git commit -m "feat(tipe-kamar): UI kelola tipe dan pilih tipe per kamar"
```

---

### Task 9: Verifikasi terhadap data nyata sebelum produksi

**Files:** tidak ada perubahan kode.

**Interfaces:**
- Consumes: semua task di atas.
- Produces: laporan hasil migrasi di salinan data.

- [ ] **Step 1: Backup Turso dan jalankan migrasi di salinan**

Catat jumlah kamar per tipe sebelum dan sesudah. Migrasi 007 harus berhenti jika ada tipe dengan harga beda.

- [ ] **Step 2: Cek angka invoice**

Untuk tiga tipe, bandingkan `fetchInvoiceSewaMasterUncached` sebelum dan sesudah. Angka harus sama.

- [ ] **Step 3: Jalankan semua test**

Run: `npm test` lalu `npm run typecheck`
Expected: PASS.

- [ ] **Step 4: Migrasi produksi**

Hanya setelah langkah 1 sampai 3 lolos, dan setelah persetujuan kamu. Tahap pembersihan kolom `harga_*` di `kamar` tidak masuk plan ini; buat rencana terpisah setelah verifikasi.

---

## Self-Review

- **Cakupan desain:** tabel tipe (Task 1), tarif dan log (Task 2), akses data dan CRUD (Task 4, 6), pindah pembaca (Task 5, 7), UI (Task 8), dan verifikasi (Task 9) mencakup seluruh bagian desain. Pembersihan kolom lama disengaja di luar plan ini, sesuai desain.
- **Konsistensi nama:** `tipe_id`, `tipe_kamar`, `DURASI_TARIF`, `listTipe`, `ubahTipe`, `hapusTipe`, dan `validasiTarif` dipakai dengan nama yang sama di semua task.
- **Review Focus:** lima baris di atas punya test di Task 1, 3, 4, dan 5.
- **Langkah yang masih terbuka untuk builder:** isi detail fungsi dan query di Task 4, 6, 7, 8 ditentukan saat eksekusi, sesuai pola yang sudah ada di kode.
