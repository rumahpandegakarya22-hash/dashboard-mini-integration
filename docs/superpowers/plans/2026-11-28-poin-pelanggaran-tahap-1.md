# Poin Pelanggaran Tahap 1: Aturan dan Mesin Hitung

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owner dapat mengatur seluruh aturan poin dari menu, dan mesin hitung lulus simulasi dari draf sanksi.

**Architecture:** Fungsi murni di `src/lib/poin/` menghitung poin aktif dan sanksi dari catatan. Migrasi 040 menyiapkan semua tabel dan isi awal. Belum ada pencatatan baru, denda, atau tampilan penghuni (tahap 2–5), jadi perilaku form pelanggaran yang sekarang tidak berubah.

**Tech Stack:** Next.js App Router, TypeScript, Turso/libSQL (`@libsql/client`), zod, `node:test` lewat `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-11-28-sistem-poin-pelanggaran-design.md`

## Global Constraints

- Tanpa dependensi baru.
- Tanggal `YYYY-MM-DD`, waktu WIB (`nowWib` dari `src/lib/core/validate`).
- Uang INTEGER rupiah penuh.
- Aturan diubah hanya oleh `owner`. `admin_finance` hanya membaca. Role lain ditolak.
- Setiap perubahan aturan dicatat dengan `writeAudit` (`src/lib/core/audit`).
- `scripts/apply-schema.ts` memecah SQL pada `;`: teks isian SQL tidak boleh memuat `;`, dan komentar `--` hanya di baris tersendiri.
- Migrasi ke database aktif (`--commit`) hanya dengan izin pemilik. Pengujian memakai database lokal atau `:memory:`.
- Commit hanya bila pemilik mengizinkan pada saat eksekusi. Branch: `feat/poin-pelanggaran-tahap-1`.

## Review Focus

1. Catatan diinput mundur atau tidak berurutan: hasil hitung sama, apa pun urutan input (Tugas 1).
2. Dua pelanggaran berkode sama di hari yang sama: yang kedua kena eskalasi, yang pertama tidak (Tugas 1).
3. Angka 0 atau negatif pada hari bersih atau masa hangus: ditolak saat disimpan, dan mesin hitung tidak boleh berputar tanpa henti (Tugas 1 dan 3).
4. Tangga kosong atau ambang ganda: ambang ganda ditolak, tangga kosong tidak menghasilkan sanksi tangga (Tugas 1 dan 3).
5. Migrasi dijalankan dua kali: tidak menggandakan isi awal dan tidak menimpa angka yang sudah diubah owner (Tugas 2).

## Peta berkas

| Berkas | Tanggung jawab |
|---|---|
| `src/lib/poin/hitung.ts` | Poin aktif, eskalasi, sanksi baru, usulan pengakhiran sewa. Murni |
| `db/schema/040_poin_pelanggaran.sql` | Tabel, kolom, isi awal |
| `src/lib/poin/skema.ts` | Validasi zod untuk masukan dari menu |
| `src/lib/poin/db.ts` | Baca dan simpan aturan |
| `src/app/api/ops/admin/aturan-poin/route.ts` | API aturan |
| `src/app/(ops)/ops/admin/aturan-poin/page.tsx`, `src/components/AturanPoinPanel.tsx` | Halaman menu |
| `src/components/module-icons.tsx` | Tautan menu (dekat baris 114) |
| `package.json` | Skrip `test:poin` |

---

### Tugas 1: Mesin hitung

**Files:**
- Create: `src/lib/poin/hitung.ts`, `src/lib/poin/hitung.test.ts`
- Modify: `package.json` (`"test:poin": "tsx --test \"src/lib/poin/**/*.test.ts\""`)

**Interfaces (Produces):**

```ts
export interface Catatan {
  id: number; tanggal: string; kode: string;
  poin: number; poinEskalasi: number;
  masaHangusHari: number; hariBersih: number; poinTurun: number;
  status: 'dicatat' | 'berlaku' | 'dibatalkan'; void: boolean;
}
export interface Tingkat { ambang: number; nama: string; denda: number; akhiriSewa: boolean }
export interface RencanaSanksi { jenis: 'tangga' | 'langsung' | 'satuan'; ambang: number; nama: string; denda: number }

export function catatanDihitung(c: Catatan[], pada: string, berlakuSejak: string | null): Catatan[];
export function poinAktif(c: Catatan[], pada: string, berlakuSejak: string | null):
  { total: number; rincian: { id: number; sisa: number; hangusPada: string }[] };
export function eskalasiUntuk(sebelumnya: Catatan[], baru: Pick<Catatan, 'id' | 'tanggal' | 'kode' | 'poin'>,
  p: { jendelaEskalasiHari: number; poinEskalasi: number }): number;
export function sanksiBaru(x: { sebelum: number; sesudah: number; tangga: Tingkat[];
  suratLangsung: number | null; dendaSatuan: number; jumlahSatuan: number; namaPelanggaran: string }): RencanaSanksi[];
export function usulAkhiriSewa(x: { catatan: Catatan[]; batasUlang: Record<string, number | null>;
  total: number; tangga: Tingkat[] }): boolean;
```

`hangusPada` = hari pertama poin tidak lagi dihitung (`tanggal + masaHangusHari + 1`).
`RencanaSanksi.ambang` = 0 untuk jenis `satuan`.

**Algoritma `poinAktif`** (tidak bisa disimpulkan dari tanda tangannya):

1. Ambil `catatanDihitung`: status `berlaku`, tidak void, `berlakuSejak <= tanggal <= pada`, urut `(tanggal, id)`.
2. Telusuri berurutan dengan daftar poin aktif dan tanggal pelanggaran terakhir.
3. Sebelum menambah catatan berikutnya (dan sekali lagi sampai `pada`), jalankan langkah turun pada `terakhir + k × hariBersih` untuk tiap `k >= 1` yang tidak melewati tanggal tujuan. Pada tiap langkah: buang dulu yang hangus, lalu kurangi `poinTurun` dari catatan aktif tertua. `hariBersih` dan `poinTurun` diambil dari catatan terakhir. Bila `hariBersih <= 0`, tidak ada langkah turun.
4. Setiap catatan yang dihitung, termasuk yang berpoin 0, mengulang hitungan hari bersih.
5. Poin catatan = `poin + poinEskalasi`. Hangus bila umurnya **lebih dari** `masaHangusHari`.

**Aturan `sanksiBaru`:**
- Tingkat baru = yang memenuhi `sebelum < ambang <= sesudah`. Yang tertinggi menjadi sanksi `tangga` (surat dan dendanya).
- Tingkat lain yang dilewati dan berdenda > 0 ikut menjadi `tangga` dengan nama `Denda tingkat <ambang>`. Yang tidak berdenda diabaikan.
- `suratLangsung` (ambang surat) menjadi `langsung` dengan denda 0, kecuali sanksi tangga dengan ambang yang sama sudah ada.
- `dendaSatuan × jumlahSatuan > 0` menjadi `satuan`, nama = `namaPelanggaran`.

`usulAkhiriSewa` benar bila jumlah catatan tak-batal satu kode mencapai `batasUlang[kode]`, atau `total >=` ambang terendah yang `akhiriSewa`. Catatan yang diberikan sudah disaring `catatanDihitung`.

- [ ] **Langkah 1: Tulis tes yang gagal.** Pembantu `c(id, tanggal, kode, poin, lain?)` mengisi bawaan 90/30/1, status `berlaku`. `TANGGA` = 1..6 dari spec (denda 100000 hanya di ambang 4, `akhiriSewa` hanya di 6). Assertion:

```ts
// Simulasi draf, disesuaikan dengan tabel tangga
test('Dina: R1 sekali = 1 poin', () => assert.equal(poinAktif([c(1,'2026-03-03','R1',1)], '2026-03-03', null).total, 1));
test('Rani: R1 tgl 3 dan 6 = 3 poin dengan eskalasi', () => {
  const a = c(1,'2026-03-03','R1',1);
  const e = eskalasiUntuk([a], { id: 2, tanggal: '2026-03-06', kode: 'R1', poin: 1 }, { jendelaEskalasiHari: 7, poinEskalasi: 1 });
  assert.equal(e, 1);
  assert.equal(poinAktif([a, c(2,'2026-03-06','R1',1,{ poinEskalasi: e })], '2026-03-06', null).total, 3);
});
test('Sari: S1 = 2, hari ke-29 masih 2, hari ke-30 jadi 1', () => { /* 2026-03-01: '2026-03-30' -> 2, '2026-03-31' -> 1 */ });
test('Maya: naik sampai 5, total denda hanya 100000', () => { /* sanksiBaru 0->2, 2->4, 4->5: jumlah denda = 100000, nama surat ambang 4 lalu 5 */ });
test('Tika: tamu 2 malam = satu sanksi satuan 600000, tanpa tangga', () => { /* sebelum=sesudah=0, dendaSatuan 300000, jumlahSatuan 2 */ });
test('Nina: dibatalkan = 0 poin', () => { /* status 'dibatalkan' */ });
test('Lala: S3 lalu pinjam kunci = 3 poin, satu SP I', () => { /* sanksiBaru 2->3, suratLangsung 3: panjang 1, ambang 3 */ });

// Batas
test('hangus: umur 90 hari dihitung, 91 hari tidak', () => { /* hariBersih 0 supaya hanya hangus yang bekerja */ });
test('lompat 3 -> 5: surat SP III dan denda tingkat 4 tetap ditagih', () => { /* ambang [5,4], denda total 100000 */ });
test('turun lalu naik lagi ke 4: didenda lagi', () => { /* sanksiBaru({sebelum:3, sesudah:4}) -> denda 100000 */ });
test('urutan input tidak mengubah hasil', () => { /* poinAktif(arr) deepEqual poinAktif([...arr].reverse()) */ });
test('hari sama, kode sama: hanya yang kedua kena eskalasi', () => { /* id 1 -> 0, id 2 -> 1 */ });
test('sebelum tanggal berlaku, void, dan status dicatat tidak dihitung', () => {});
test('catatan berpoin 0 mengulang hitungan hari bersih', () => {});
test('hariBersih 0 tidak membuat perulangan tanpa henti', () => {});
test('tangga kosong: tidak ada sanksi tangga', () => {});
test('usul akhiri sewa: tamu ke-3 atau total 6', () => {});
```

Lengkapi isi tes yang berupa komentar dengan nilai pada komentarnya sebelum menjalankan.

- [ ] **Langkah 2:** `npm run test:poin`. Diharapkan GAGAL karena modul belum ada.
- [ ] **Langkah 3:** Implementasi `hitung.ts` sesuai antarmuka dan algoritma.
- [ ] **Langkah 4:** `npm run test:poin` dan `npm run typecheck`. Diharapkan semua lulus.
- [ ] **Langkah 5:** Commit `feat(poin): mesin hitung poin dan sanksi`.

---

### Tugas 2: Migrasi 040 dan isi awal

**Files:**
- Create: `db/schema/040_poin_pelanggaran.sql`, `src/lib/poin/migrasi.test.ts`

**Interfaces (Produces):** tabel di bawah, dipakai Tugas 3 dan tahap berikutnya. Sebelum menulis, pastikan nomor 040 belum dipakai (`ls db/schema`).

- `aturan_pelanggaran(id INTEGER PK, kode TEXT UNIQUE, nama TEXT, kelompok TEXT CHECK(kelompok IN ('ringan','sedang','berat')), poin INTEGER CHECK(poin>=0), bukti TEXT, denda_satuan INTEGER DEFAULT 0, satuan TEXT, surat_langsung INTEGER, batas_ulang INTEGER, aktif INTEGER DEFAULT 1)`
- `tangga_sanksi(ambang INTEGER PK CHECK(ambang>0), nama TEXT, denda INTEGER DEFAULT 0, tindakan TEXT, pesan TEXT, akhiri_sewa INTEGER DEFAULT 0)`
- `sanksi_penghuni(id INTEGER PK, id_penghuni TEXT, pelanggaran_id INTEGER REFERENCES pelanggaran_peraturan(id), jenis TEXT CHECK(jenis IN ('tangga','langsung','satuan')), ambang INTEGER NOT NULL DEFAULT 0, nama TEXT, denda INTEGER DEFAULT 0, jatuh_tempo TEXT, status TEXT DEFAULT 'belum_dilaksanakan', dibayar_pada TEXT, jurnal_id INTEGER, UNIQUE(pelanggaran_id, jenis, ambang))`. `ambang` wajib NOT NULL: SQLite menganggap NULL selalu berbeda, sehingga denda per satuan bisa tertagih dua kali.
- `ALTER TABLE pelanggaran_peraturan ADD COLUMN` (satu per statement, semua nullable): aturan_id, kode, poin, poin_eskalasi, jumlah_satuan, denda_satuan, masa_hangus_hari, hari_bersih, poin_turun, jam, area, bukti_url, saksi, diberitahu_pada, keberatan_pada, keberatan_alasan, status, diputus_oleh, diputus_pada, void_pada, void_oleh, void_alasan. `poin_turun` tidak tertulis di daftar spec, tetapi diperlukan agar riwayat tidak berubah saat angkanya diatur ulang.
- `app_config`: `poin_masa_hangus_hari` 90, `poin_hari_bersih` 30, `poin_turun` 1, `poin_jendela_eskalasi_hari` 7, `poin_eskalasi` 1, `poin_jam_pemberitahuan` 24, `poin_jam_keberatan` 48, `poin_jam_keputusan` 48, `poin_hari_bayar_denda` 7, `poin_berlaku_sejak` '' (kosong = belum diberlakukan).

Semua isian memakai `INSERT OR IGNORE`.

**Isi awal `aturan_pelanggaran`** (`bukti` disalin dari dokumen sumber, kolom "Bukti yang sah"; untuk kelompok berat diisi "Bukti sesuai prosedur penegakan"):

| kode | nama | poin | surat_langsung | denda/satuan | batas_ulang |
|---|---|---|---|---|---|
| R1 | Alat makan/masak tidak dicuci setelah dipakai | 1 | | | |
| R2 | Rambut rontok tidak dibuang ke tong sampah setelah mandi di KM umum | 1 | | | |
| R3 | Sampah pribadi/sisa makanan tidak dibuang | 1 | | | |
| R4 | Bahan makanan kedaluwarsa atau berjamur di kulkas/rak | 1 | | | |
| R5 | Barang pribadi tanpa label di area umum lebih dari 24 jam | 1 | | | |
| R6 | Peralatan umum tidak dikembalikan ke tempatnya | 1 | | | |
| S1 | Memakai alat/bahan milik penghuni lain tanpa izin | 2 | | | |
| S2 | Kompor/alat listrik menyala tanpa pengawasan | 2 | | | |
| S3 | Tidak mengunci gerbang pukul 22.00–06.00 | 2 | | | |
| S4 | Tidak membersihkan kotoran besar akibat ulah sendiri | 2 | | | |
| S5 | Kebisingan setelah pukul 22.00 setelah 1x pengingat | 2 | | | |
| B1 | Teman menginap | 0 | | 300000 / malam | 3 |
| B2 | Menyewakan kembali kamar | 0 | 3 | | 1 |
| B3 | Meminjamkan kunci gerbang/akses tanpa izin | 1 | 3 | | 2 |
| B4 | Merusak fasilitas (ganti rugi diisi manual) | 0 | | 1 / rupiah | 2 |
| B5 | Membawa minuman keras | 3 | 3 | | 2 |
| B6 | Membawa lawan jenis ke kamar tanpa pendampingan atau izin | 4 | | | |
| B7 | Narkoba atau senjata tajam tidak sesuai fungsi | 0 | | | 1 |
| B8 | Mencuri barang milik orang lain (ganti rugi diisi manual) | 0 | | 1 / rupiah | 1 |
| B9 | Merusak/menutupi CCTV, memalsukan bukti, mengintimidasi pelapor | 4 | | | 2 |
| B10 | Kekerasan atau pelecehan terhadap penghuni/staff | 0 | | | 1 |

Kolom kosong = 0 untuk denda, NULL untuk lainnya. Ganti rugi manual memakai satuan "rupiah": denda 1 per satuan, jumlah satuan = nilai ganti rugi.

**Isi awal `tangga_sanksi`:** ambang, nama, dan denda persis tabel di spec. `akhiri_sewa` = 1 hanya pada 6. `pesan` diisi templat dengan penanda `{nama} {pelanggaran} {tanggal} {poin} {total} {sanksi} {denda}`.

- [ ] **Langkah 1: Tes yang gagal.** Di `:memory:`: buat `occupancy_history`, `pelanggaran_peraturan` (DDL dari migrasi 033), dan `app_config`. Jalankan berkas 040 dengan pemecah statement yang sama seperti `apply-schema.ts` (abaikan "duplicate column name"). Assertion: 21 aturan, 6 tingkat, 10 baris `poin_`. Ubah `poin` R1 menjadi 5, jalankan lagi: tetap 21 aturan dan R1 masih 5. Insert `sanksi_penghuni` jenis `satuan` dua kali untuk `pelanggaran_id` sama: yang kedua harus ditolak.
- [ ] **Langkah 2:** `npm run test:poin`. Diharapkan GAGAL (berkas SQL belum ada).
- [ ] **Langkah 3:** Tulis SQL.
- [ ] **Langkah 4:** `npm run test:poin` lulus. `npx tsx scripts/apply-schema.ts db/schema/040_poin_pelanggaran.sql` (dry-run, tanpa `--commit`) menampilkan statement utuh.
- [ ] **Langkah 5:** Commit `feat(poin): migrasi 040 aturan dan sanksi`.

---

### Tugas 3: Validasi, baca-simpan, dan API aturan

**Files:**
- Create: `src/lib/poin/skema.ts`, `src/lib/poin/skema.test.ts`, `src/lib/poin/db.ts`, `src/app/api/ops/admin/aturan-poin/route.ts`

**Interfaces:**
- Consumes: tabel Tugas 2, `Tingkat` dari Tugas 1.
- Produces:
  - `AturanSkema`, `TingkatSkema`, `ParameterSkema` (zod) beserta tipe `Aturan`, `Parameter`
  - `bacaAturan(db?): Promise<{ aturan: Aturan[]; tangga: (Tingkat & { tindakan: string; pesan: string })[]; parameter: Parameter }>`
  - `simpanAturan`, `simpanTingkat`, `hapusTingkat(ambang)`, `simpanParameter` (parameter `db` opsional di akhir, untuk tes)
  - `GET` (owner, admin_finance) mengembalikan `bacaAturan`. `PUT` (owner) body `{ jenis: 'aturan' | 'tingkat' | 'parameter', data }`. `DELETE` (owner) body `{ ambang }`.

**Batas validasi:** kode `^[A-Z]\d{1,2}$`; nama 3–120 karakter; poin 0–100; denda 0–100.000.000; `batas_ulang` NULL atau ≥1; `surat_langsung` NULL atau ambang yang ada di tangga; masa hangus 1–3650; hari bersih 0–365 (0 = tanpa pengurangan); poin turun 0–100; jendela eskalasi 0–365; eskalasi 0–100; semua batas jam 1–720; hari bayar 1–90; `berlaku_sejak` kosong atau `YYYY-MM-DD` yang valid. Aturan tidak dihapus, hanya dinonaktifkan. Tingkat yang dipakai `surat_langsung` tidak bisa dihapus.

- [ ] **Langkah 1: Tes yang gagal** `skema.test.ts`: masa hangus 0 ditolak; hari bersih -1 ditolak dan 0 diterima; poin -1 ditolak; `berlaku_sejak` `2026-02-30` ditolak dan `''` diterima. Pada `:memory:` berisi migrasi 040: `simpanTingkat` dengan ambang yang sudah ada memperbarui baris (tetap 6 baris); `hapusTingkat(3)` ditolak karena dipakai B2, B3, B5.
- [ ] **Langkah 2:** `npm run test:poin` gagal.
- [ ] **Langkah 3:** Implementasi. Pola akses, audit, dan pesan galat mengikuti `src/app/api/ops/admin/jenis-pelanggaran/route.ts`. `GET` membaca langsung dari database, bukan cache `getConfig`.
- [ ] **Langkah 4:** `npm run test:poin` dan `npm run typecheck` lulus.
- [ ] **Langkah 5:** Commit `feat(poin): API aturan poin`.

---

### Tugas 4: Halaman Aturan Poin

**Files:**
- Create: `src/app/(ops)/ops/admin/aturan-poin/page.tsx`, `src/components/AturanPoinPanel.tsx`
- Modify: `src/components/module-icons.tsx` (tautan "Aturan Poin" di bawah "Jenis Pelanggaran")

**Interfaces:** Consumes API Tugas 3.

Tiga bagian: Daftar Pelanggaran (tambah, ubah, nonaktifkan), Tangga Sanksi, Angka Umum. `admin_finance` melihat semua isian dalam keadaan terkunci. Bila `berlaku_sejak` kosong, tampilkan keterangan "Poin belum diberlakukan". Di atas daftar tulis "Perubahan hanya berlaku untuk catatan baru". Gaya dan keadaan memuat/galat mengikuti `JenisPelanggaranPanel.tsx`; penjaga akses halaman mengikuti `jenis-pelanggaran/page.tsx`.

- [ ] **Langkah 1:** Buat halaman, panel, dan tautan menu.
- [ ] **Langkah 2:** `npm run typecheck && npm run build` lulus.
- [ ] **Langkah 3:** Cek di preview memakai **salinan lokal** database yang sudah diberi migrasi 040: ubah poin R1 lalu muat ulang (tersimpan); masa hangus 0 (ditolak dengan pesan); lebar 375 px tanpa geser samping.
- [ ] **Langkah 4:** Commit `feat(poin): halaman Aturan Poin`.
- [ ] **Langkah 5:** Minta izin pemilik sebelum menjalankan migrasi 040 `--commit` ke database aktif. Migrasi diterapkan **sebelum** kode di-merge ke `main`.

---

## Sesudah tahap 1

Tahap 2–5 (pencatatan, denda, tampilan owner, Teman Rara) dibuatkan rencana sendiri setelah tahap sebelumnya dipakai. Pada tahap 1, form pelanggaran lama tetap dipakai dan belum memberi poin.
