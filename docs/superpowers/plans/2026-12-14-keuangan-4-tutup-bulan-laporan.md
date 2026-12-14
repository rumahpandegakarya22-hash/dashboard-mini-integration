# Keuangan 4: Tutup Bulan dan Laporan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Siklus langkah 8-11: rekonsiliasi, penyesuaian, kunci periode, dan lima laporan.

**Architecture:** `tutup.ts` di atas `akt_rekonsiliasi` dan `akt_periode_tutup`; penguncian dijaga trigger yang sudah ada. Laba rugi, neraca, arus kas memakai mesin yang ada (sudah membaca `akt_*` saat `BUKU_BARU`); perubahan ekuitas dan CALK ditambahkan.

**Tech Stack:** Next.js, TypeScript, libSQL, zod, node:test, Playwright.

**Spec:** [desain menu Keuangan](../specs/2026-12-14-keuangan-design.md), bagian "Tutup bulan" dan "Laporan".

**Prasyarat:** Keuangan 2 dan 3 selesai.

## Global Constraints

- Jangan menulis ke database aktif.
- Hak akses Owner dan Finance; **buka kunci hanya Owner**.
- Periode terkunci menolak jurnal baru; koreksi dan void sesudahnya bertanggal hari ini.
- Input manual wajib lampiran; penyesuaian juga wajib alasan.

## Keputusan yang diambil di rencana ini

1. Penyesuaian tidak boleh memakai 1003, 2004, 2005, 2009, atau akun anak persediaan/alat: saldo akun itu dipegang rincian tagihan dan stok.
2. Kunci hanya berurutan: bulan sebelumnya (yang punya transaksi) harus sudah terkunci.
3. Buka kunci hanya untuk bulan terkunci paling akhir, wajib alasan, tercatat di audit.

## Review Focus

- Membatalkan "bayar di muka": seluruh amortisasinya ikut terbalik.
- Kunci diklik saat ada transaksi baru masuk di bulan itu: rekonsiliasi lama tidak boleh dianggap masih cocok.
- Mengunci bulan berjalan atau masa depan: ditolak.
- Penyesuaian debit ≠ kredit, satu baris, atau akun nonaktif: ditolak.
- Neraca sebelum dan sesudah tutup tahun: aset = liabilitas + ekuitas.

---

### Task 1: Dibayar di muka dan amortisasi

**Files:** Modify `src/lib/akuntansi/jenis.ts`, `posting.ts`, `FormTransaksi.tsx`; Test `jenis.test.ts`, `posting.test.ts`

**Interfaces:** jenis `{ jenis: 'beban_dimuka'; akun; kas; nominal; jumlahBulan /* 2..240 */ }`. Id utama Dr 1005 / Cr kas; anak `AMT-<id>-<n>` sumber sistem Dr `akun` / Cr 1005, bertanggal akhir bulan mulai bulan bayar, bulan terakhir menyerap sisa, keterangan diawali "Amortisasi bln-". `batalkanTransaksi` membalik anaknya juga.

- [ ] **Step 1: Tes gagal:** 1.000.000 / 3 bulan → 333.333, 333.333, 333.334; 1005 nol di akhir; batal → saldo 1005 dan beban nol; 1 bulan ditolak.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/posting.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): beban dibayar di muka"`

### Task 2: Rekonsiliasi, penyesuaian, kunci

**Files:** Create `src/lib/akuntansi/tutup.ts`, `tutup.test.ts`

**Interfaces:**
- Consumes: `tulisTransaksi`, `saldoAkun` diperluas `saldoAkun(db, kode, sampai?: string)`, `susutkanAlat`, `alatBelumLengkap`, `sinkronInventory`
- Produces:
```ts
export function rekonsiliasi(db: Client, p: { periode: string; akun: number; saldoNyata: number; catatan?: string; oleh: string }): Promise<{ saldoBuku: number; selisih: number }>;
export function penyesuaian(db: Client, p: { id: string; tanggal: string; baris: Baris[]; alasan: string; lampiranId: string; oleh: string; hariIni: string }): Promise<void>; // jenis 'penyesuaian'
export function periksaTutup(db: Client, inv: Client, periode: string, hariIni: string): Promise<string[]>; // [] = boleh dikunci
export function kunci(db: Client, inv: Client, p: { periode: string; oleh: string; hariIni: string }): Promise<void>;
export function bukaKunci(db: Client, p: { periode: string; alasan: string }): Promise<void>;
```
`periksaTutup` mengembalikan kalimat per penghalang: bulan belum berakhir; bulan sebelumnya belum dikunci; akun `kas_bank` yang bergerak atau bersaldo belum direkonsiliasi atau saldo buku sekarang ≠ saldo nyata; saldo 2009 per akhir bulan ≠ 0; ada alat belum lengkap; ada pemakaian belum bernilai; `akt_transaksi_timpang` tidak kosong. `kunci` menjalankan sinkron dan penyusutan dulu, lalu memeriksa ulang di dalam transaksi tulis.

- [ ] **Step 1: Tes gagal:** selisih ≠ 0 menghalangi; transaksi baru sesudah rekonsiliasi membuatnya menghalangi lagi; kunci → `catatTransaksi` bertanggal bulan itu `TERKUNCI`; batalkan sesudah kunci bertanggal hari ini; `bukaKunci` bulan bukan terakhir ditolak; penyesuaian memakai 1003 ditolak; penyesuaian timpang, satu baris, atau akun nonaktif ditolak; mengunci bulan berjalan atau masa depan ditolak.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/tutup.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): tutup bulan"`

### Task 3: Tab Tutup bulan

**Files:** Create `src/app/api/ops/keuangan/tutup/route.ts`, `src/components/keuangan/TutupPanel.tsx`; Modify `KeuanganPanel.tsx`; Test `e2e/keuangan.spec.ts`

`GET ?periode=` → `{ akunKas (saldo buku, saldo nyata), piutang, utang, penghalang, terkunci }`. `POST { aksi: 'rekonsiliasi'|'penyesuaian'|'kunci'|'buka' }`; `buka` selain owner → 403. Layar: tiga langkah berurutan; tombol Kunci mati selama `penghalang` tidak kosong dan daftarnya tampil.

- [ ] **Step 1: Tes e2e gagal:** finance mengisi saldo, kunci, lalu form transaksi menolak tanggal bulan itu; finance tidak punya tombol Buka; owner membuka.
- [ ] **Step 2:** `E2E_CHANNEL=msedge npx playwright test e2e/keuangan.spec.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS, `npm run typecheck`
- [ ] **Step 5:** `git commit -m "feat(keuangan): tab tutup bulan"`

### Task 4: Perubahan ekuitas dan CALK

**Files:** Create `src/lib/laporan/ekuitas.ts`, `calk.ts`, `ekuitas.test.ts`; Modify `src/lib/laporan/template.ts`

**Interfaces:**
```ts
export function buildPerubahanEkuitas(dari: string, sampai: string): Promise<LaporanTable>;
export function buildCalk(sampai: string): Promise<{ kebijakan: string; rincian: LaporanTable[] }>; // aset tetap, utang, deposit per penghuni
export function htmlPerubahanEkuitas(r: LaporanTable, periode: string, by: string): string;
export function htmlCalk(r: Awaited<ReturnType<typeof buildCalk>>, periode: string, by: string): string;
```
Baris: Ekuitas awal, Tambahan modal (3001 + 3002 periode), Laba bersih (sama dengan `buildLabaRugi`), Prive, Ekuitas akhir. Teks kebijakan di `app_config` kunci `calk_kebijakan`, bawaan: basis akrual, SAK EMKM, penyusutan garis lurus, persediaan FIFO. Teks dari pengguna di-escape di HTML.

- [ ] **Step 1: Tes gagal:** ekuitas akhir = total ekuitas `buildNeraca(sampai)`; awal periode berikutnya = akhir periode ini; `<script>` dalam kebijakan keluar ter-escape.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/laporan/ekuitas.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(laporan): perubahan ekuitas dan CALK"`

### Task 5: Tab Laporan, PDF, dan bulanan

**Files:** Create `src/components/keuangan/LaporanPanel.tsx`; Modify `src/app/api/ops/admin/laporan-keuangan/route.ts`, `pdf/route.ts`, `src/lib/laporan-bulanan/registry.ts`, `KeuanganPanel.tsx`; Test `src/lib/laporan-bulanan/registry.test.ts`, `e2e/keuangan.spec.ts`

Jenis baru `'Ekuitas' | 'CALK'`, hanya saat `bukuBaru()`; masuk daftar riwayat (`laporan_riwayat.jenis` teks bebas, tanpa migrasi), registry (`tersembunyi: true`, dilampirkan email), dan file lengkap. Tab Laporan (Owner, Finance): pilih bulan, lima laporan, unduh, arsipkan, edit teks CALK; laporan bulan yang belum dikunci diberi tanda "sementara".

- [ ] **Step 1: Tes gagal:** registry berisi dua jenis baru hanya bila `BUKU_BARU=1`; e2e: lima laporan tampil untuk bulan uji dan PDF berstatus 200.
- [ ] **Step 2:** `npm run test:laporan` dengan env uji dan e2e → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** `npm test`, `npx tsx --env-file=.env.test --test "src/lib/laporan-bulanan/**/*.test.ts"`, `npx playwright test` → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): tab laporan"`

## Selesai kalau

Periode terkunci menolak jurnal baru; lima laporan keluar dari `akt_jurnal`; neraca memenuhi aset = liabilitas + ekuitas; ekuitas akhir sama di neraca dan perubahan ekuitas.
