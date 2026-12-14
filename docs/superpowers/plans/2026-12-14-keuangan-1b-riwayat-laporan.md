# Keuangan 1b: Salin Riwayat dan Laporan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seluruh `jurnal_transaksi` bisa disalin ke tabel baru dengan selisih nol, dan laporan keuangan serta laporan bulanan bisa membaca tabel baru.

**Architecture:** Satu fungsi salin (satu baris lama = satu transaksi berbaris dua) dan satu fungsi banding. Laporan memilih sumber lewat `BUKU_BARU`; selama kosong, perilaku sekarang tidak berubah. Penyalinan di database aktif dan penyalaan `BUKU_BARU` dilakukan di rencana 5.

**Tech Stack:** TypeScript, libSQL, `node:test` lewat `tsx`.

**Spec:** [../specs/2026-12-14-keuangan-design.md](../specs/2026-12-14-keuangan-design.md). Butuh [rencana 1](2026-12-14-keuangan-1-fondasi.md) selesai.

## Global Constraints

- Selisih nol: untuk tiap akun dan tiap bulan, total debit dan kredit tabel baru = tabel lama sesudah dipetakan.
- Tabel lama hanya dibaca.
- Kode akun atau keterangan yang tidak dikenali menghentikan penyalinan; tidak ada tebakan dan tidak ada salinan sebagian.
- Jangan menjalankan `--commit` terhadap database aktif.

## Keadaan data (cadangan 2026-12-14)

712 baris, 2026-03-29 s.d. 2027-03-01. Tidak ada akun kosong, nominal nol, atau tanggal rusak. 13 akun terpakai. Seluruh baris 2104 adalah DP (24 terima, 12 pemakaian).

**Di luar jangkauan penyalinan:** invoice, payment, dan jurnal lama tidak sepakat (invoice sewa aktif Rp179.150.000; payment sewa dan DP Rp172.000.000; jurnal kas sewa ditambah DP dipakai Rp182.350.000). Salinan mengikuti jurnal, karena itu sumber laporan. Data ini sebagian dummy.

## Review Focus

- Skrip dijalankan dua kali: tidak ada baris ganda (Task 1).
- Ada akun baru terpakai sejak cadangan dibuat: berhenti dan menyebut kodenya (Task 1).
- Baris 2104 yang deposit jaminan, bukan DP: berhenti, tidak masuk 2004 (Task 1).
- Akun tambahan buatan pengguna: tetap terjumlah di neraca dan laba rugi (Task 2).
- Bulan tanpa transaksi: laporan nol, bukan galat (Task 2).

---

### Task 1: Salin dan banding

**Files:**
- Create: `src/lib/akuntansi/salin.ts`, `src/lib/akuntansi/salin.test.ts`, `scripts/salin-riwayat.ts`
- Modify: `db/migrasi/004_akuntansi.sql` bila kolom `akt_transaksi.kategori` belum ada

**Interfaces:**
- Consumes: `dbUji()` (rencana 1).
- Produces:

```ts
export const PETA_AKUN: Record<number, number>;
export function salinRiwayat(db: Client): Promise<{ disalin: number; dilewati: number }>;
export function bandingkan(db: Client): Promise<{ akun: number; bulan: string; lama: [number, number]; baru: [number, number] }[]>; // [debit, kredit]; kosong = cocok
```

`PETA_AKUN`: 1103→1002, 1202→1502, 1252→1505, 1902→1594, 2104→2004, 2105→2004, 4101→4001, 5101→5001, 5102→5003, 5104→5006, 5127→5005, 5129→4901, 6102→5007. Baris 2104 hanya diterima bila keterangannya diawali `Terima DP` atau `Pemakaian DP`.

Per baris lama: transaksi `id = 'LAMA-<id>'`, `tanggal`, `keterangan`, `kategori` sama persis, `jenis = 'riwayat'`, `sumber = 'sistem'`, `dibuat_oleh = 'salin-riwayat'`; dua baris jurnal. Baris "Pemakaian DP" menjadi 2004 di debit dan kredit; disimpan apa adanya supaya mutasinya tetap sama. Seluruh penyalinan satu transaksi `write`.

- [ ] **Step 1: Tulis tes** (data lama dibuat di `dbUji()` dengan `db/seed/awal.sql`)

| Tes | Assertion |
|---|---|
| `tiga belas pasangan akun disalin tanpa selisih` | `bandingkan()` → `[]`, `akt_transaksi_timpang` kosong |
| `dijalankan dua kali` | panggilan kedua `{ disalin: 0, dilewati: n }` |
| `akun tak dikenal menghentikan semuanya` | baris akun 5106 → rejects `/5106/`, `akt_transaksi` kosong |
| `2104 bukan DP menghentikan` | keterangan `Terima deposit kamar 3` → rejects, kosong |
| `bandingkan menangkap selisih` | tambah satu baris lama sesudah menyalin → satu selisih pada akun dan bulan itu |

- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementasikan. Skrip: tanpa argumen hanya melaporkan jumlah dan kode yang tidak dikenal; `--commit` menyalin lalu mencetak hasil `bandingkan` dan keluar dengan kode 1 bila ada selisih. Ikuti pola `scripts/migrate.ts`.
- [ ] **Step 4:** `npm test` → PASS. Lalu jalankan terhadap salinan cadangan di berkas sementara: 712 disalin, 0 selisih.
- [ ] **Step 5: Commit** `feat(keuangan): salin riwayat jurnal`

### Task 2: Laba rugi, neraca, arus kas

**Files:**
- Create: `src/lib/laporan/sumber.ts`, `src/lib/laporan/generator.test.ts`
- Modify: `src/lib/laporan/generator.ts`, `src/lib/core/turso.ts` (hanya bila tes butuh mengganti klien)

**Interfaces:**
- Produces: `export const bukuBaru = (): boolean => process.env.BUKU_BARU === '1';`
- `buildLabaRugi`, `buildArusKas`, `buildNeraca` tidak berubah tanda tangannya.

Sumber baru dikelompokkan menurut kode: kas = `kas_bank = 1`; 1004 dan 1503 menjumlah akun anaknya; akun yang tidak punya baris sendiri masuk baris "lainnya" di kelompoknya, sehingga total selalu memuat semua akun. Titipan arus kas: 2005 dan 2006.

Perbedaan yang diharapkan, dan hanya ini:
1. Empat baris penyusutan menjadi satu (5007).
2. DP masuk penerimaan sewa, bukan titipan (sudah diputuskan di spec).
3. Perawatan elektronik menjadi Beban Perawatan.

- [ ] **Step 1: Tulis tes** `laporan lama dan baru sama`: untuk tiap bulan dalam data uji, total pendapatan, total beban, laba bersih, kas awal, kas akhir, total aset, total kewajiban, total ekuitas identik antara `BUKU_BARU` kosong dan `1` sesudah `salinRiwayat`; tiap bulan total aset = kewajiban + ekuitas. Tambah `akun buatan pengguna ikut terjumlah` dan `bulan kosong nol`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementasikan.
- [ ] **Step 4:** `npm test` → PASS. Ulangi pembandingan terhadap salinan cadangan: tiap bulan 2026-03 s.d. 2027-03 sama.
- [ ] **Step 5: Commit** `feat(laporan): baca buku baru di balik BUKU_BARU`

### Task 3: Laporan bulanan dan analitik

**Files:**
- Modify: `src/lib/laporan-bulanan/builders/keuangan.ts`, `owner.ts`, `kpi.ts`, `src/lib/analitik/ambil.ts`
- Test: `src/lib/laporan-bulanan/builders/sumber-baru.test.ts`

**Interfaces:**
- Consumes: `bukuBaru()` (Task 2).

Tipe keluaran tidak berubah (`TransaksiJurnal`, `DataKinerjaKeuangan`). Nama akun yang tampil adalah nama akun baru. `perKategori` memakai `akt_transaksi.kategori`.

- [ ] **Step 1: Tulis tes:** jumlah transaksi, total per kategori, kas masuk dan keluar harian, serta angka KPI identik antara dua sumber untuk tiap bulan data uji.
- [ ] **Step 2-4:** FAIL → implementasi → PASS; `npm run test:laporan` dan `npm run typecheck` PASS.
- [ ] **Step 5: Commit** `feat(laporan): laporan bulanan baca buku baru`

---

## Sesudah rencana ini

Belum ada yang berubah di database aktif. Penyalinan dan `BUKU_BARU=1` dilakukan di rencana 5, sesudah semua penulis jurnal lama pindah (rencana 2-4); kalau dinyalakan lebih awal, input dari menu lama hilang dari laporan.
