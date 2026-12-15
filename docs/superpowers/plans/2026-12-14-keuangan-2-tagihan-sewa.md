# Keuangan 2: Tagihan dan Sewa

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sewa, cicilan, DP, denda, selisih kamar, dan deposit dicatat lewat menu Keuangan ke `akt_*`.

**Architecture:** Semua tulisan jurnal lewat `posting.ts`. Logika tagihan di `src/lib/akuntansi/tagihan.ts` dan `titipan.ts`; `invoice_sewa` tetap ditulis (dibaca Teman Rara, n8n, pengingat). Seluruh jalur baru hanya hidup bila `bukuBaru()` (env `BUKU_BARU=1`), supaya uji coba tidak mengotori data yang masih dibaca sistem lama.

**Tech Stack:** Next.js App Router, TypeScript, libSQL, zod, node:test (tsx), Playwright.

**Spec:** [desain menu Keuangan](../specs/2026-12-14-keuangan-design.md), [desain pembayaran sewa](../specs/2026-12-14-pembayaran-sewa-design.md) (1110 = 1003, 2105 = 2004, 2104 = 2005, `payment` = `akt_alokasi`).

## Global Constraints

- Jangan menulis ke database aktif. Uji hanya berkas sementara atau `e2e/.tmp/uji.db`.
- Nominal bilangan bulat rupiah; debit = kredit; jurnal tidak diubah atau dihapus.
- Input uang manual wajib lampiran. Jurnal buatan sistem `sumber = 'sistem'`.
- `keterangan` jurnal baru tidak memuat nama orang: pakai `id_penghuni` dan nomor kamar (calon penghuni: nomor invoice dan kamar).
- Hak akses: Owner, Admin, Finance untuk uang penghuni.
- `keterangan` diawali "Pengakuan sewa" (pengakuan) dan "Terima sewa" (penerimaan sewa): grafik dan dashboard menyaring lewat teks itu.
- Tanpa dependensi baru. Komentar kode minimal.

## Keputusan yang diambil di rencana ini

1. Tagihan terbit tidak minta lampiran (invoice-nya sendiri buktinya); setiap penerimaan uang wajib.
2. Diskon sewa di bulan pertama periode; listrik tambahan ke 4006, sewa ke 4001, denda ke 4005.
3. Sistem baru tidak menulis tabel `payment`.
4. Pembalik jurnal bertanggal masa depan memakai tanggal aslinya, bukan hari ini.
5. Kerusakan yang dipotong dari deposit masuk 4005.

## Review Focus

- Jurnal tagihan dibatalkan dari daftar Transaksi umum: harus ditolak, hanya boleh lewat tagihan.
- Dua admin mencatat cicilan bersamaan: total alokasi tidak pernah melebihi total tagihan.
- Tagihan terbit untuk periode yang bulannya sudah dikunci: pengakuan jatuh di tanggal terbit, bukan gagal.
- Penghuni dengan DP lebih besar dari tagihan pertama: sisa DP tetap tercatat dan dipakai tagihan berikutnya.
- Void kwitansi yang membuat tagihan lunas kembali belum lunas: `invoice_sewa.tanggal_pembayaran` dikosongkan lagi.

## Berkas

| Berkas | Isi |
|---|---|
| `src/lib/akuntansi/posting.ts` | tambah penulis jurnal sistem dan penjaga jenis |
| `src/lib/akuntansi/tagihan.ts` | terbit, bayar, void |
| `src/lib/akuntansi/titipan.ts` | DP dan deposit jaminan |
| `src/lib/akuntansi/terbit-sewa.ts` | invoice_sewa + tagihan dari hitungan form lama |
| `src/app/api/ops/keuangan/tagihan/route.ts` | API |
| `src/components/keuangan/TagihanPanel.tsx`, `FormTagihan.tsx` | tab Tagihan |

---

### Task 1: Penulis jurnal sistem

**Files:** Modify `src/lib/akuntansi/posting.ts`; Test `src/lib/akuntansi/posting.test.ts`

**Interfaces:**
- Produces:
```ts
export interface TransaksiSistem {
  id: string; tanggal: string; jenis: string; keterangan: string; baris: Baris[]; oleh: string;
  lampiranId?: string;            // ada → sumber 'manual', tidak ada → 'sistem'
  idPenghuni?: string | null; pihak?: string | null;
  kategori?: 'Operasional' | 'Non-Operasional';
}
export function tulisTransaksi(tx: Transaction, t: TransaksiSistem): Promise<boolean>; // false = id sudah ada
export function balikTransaksi(tx: Transaction, id: string, p: { alasan: string; oleh: string; hariIni: string }): Promise<string>; // id pembalik
export function dalamTransaksi<T>(db: Client, kerja: (tx: Transaction) => Promise<T>): Promise<T>; // sudah ada, jadikan export
export const JENIS_MODUL: ReadonlySet<string>; // tagihan_terbit, akui_pendapatan, terima_tagihan, dp, potong_dp, deposit_terima, deposit_potong, deposit_kembali
```
- `batalkanTransaksi` memakai `balikTransaksi` dan menolak jenis di `JENIS_MODUL` dengan `INVALID` "Batalkan lewat menu Tagihan."

- [ ] **Step 1: Tulis tes yang gagal**
  - `tulisTransaksi` baris timpang → ditolak; tanpa baris → diterima (kepala saja).
  - `tulisTransaksi` dua kali id sama → kedua `false`, jumlah baris jurnal tetap.
  - `batalkanTransaksi` pada jenis `terima_tagihan` → `galat('INVALID')`.
  - `balikTransaksi` transaksi bertanggal `2027-01-05` dengan `hariIni: '2026-12-14'` → pembalik bertanggal `2027-01-05`.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/posting.test.ts` → FAIL
- [ ] **Step 3: Implementasi.** `tulisTransaksi` memakai `cekPeriode` dan `tulisBaris`, menolak bila jumlah debit ≠ kredit.
- [ ] **Step 4:** perintah yang sama → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): penulis jurnal sistem"`

### Task 2: Terbit tagihan

**Files:** Create `src/lib/akuntansi/tagihan.ts`, `tagihan.test.ts`

**Interfaces:**
- Consumes: `tulisTransaksi`, `dalamTransaksi`
- Produces:
```ts
export interface TagihanBaru {
  nomor: string; idPenghuni: string; noKamar: string;
  jenis: 'sewa' | 'denda' | 'selisih_kamar' | 'tambahan';
  periodeAwal?: string; jumlahBulan?: number;   // wajib untuk sewa
  sewa: number; listrik?: number; denda?: number; diskon?: number; pajak?: number;
  invoiceSewaId?: number; tanggal: string; oleh: string;
}
export function terbitTagihan(tx: Transaction, t: TagihanBaru): Promise<number>; // akt_tagihan.id
export function saldoTagihan(db: Client | Transaction, f?: { idPenghuni?: string; terbuka?: boolean }): Promise<SaldoTagihan[]>;
// SaldoTagihan = { id, nomor, idPenghuni, jenis, periodeAkhir, total, dibayar, sisa, voidPada }
```
Jurnal (id `TAG-<nomor>`, jenis `tagihan_terbit`): Dr 1003 `sewa+listrik+denda-diskon+pajak`; Dr 4901 `diskon`; Cr 2004 `sewa+listrik`; Cr 4005 `denda`; Cr 2006 `pajak`. Pengakuan per bulan (id `TAG-<nomor>-A<n>`, jenis `akui_pendapatan`): Dr 2004 / Cr 4001 (sewa) dan Cr 4006 (listrik); bulan terakhir menyerap pembulatan. Tanggal pengakuan = awal bulan sewa; bila bulannya terkunci, `tanggal` terbit. Tanpa periode (selisih/tambahan/denda): sewa langsung Cr 4001, tidak lewat 2004. `bruto` = sewa+listrik+denda.

- [ ] **Step 1: Tes gagal** (penghuni uji disisipkan ke `occupancy_history`):
  - sewa 3 bulan, sewa 3.000.000, listrik 150.000, diskon 100.000 → saldo 1003 = 3.050.000; 4001 per bulan 1.000.000; 4006 per bulan 50.000; 4901 = 100.000; setelah semua tanggal 2004 = 0; view `akt_transaksi_timpang` kosong.
  - 100.000 dibagi 3 bulan → 33.333, 33.333, 33.334.
  - jenis denda 50.000 → Dr 1003 / Cr 4005, `sisa` 50.000.
  - bulan periode terkunci → pengakuan bertanggal `tanggal` terbit.
  - nomor sama dua kali → ditolak, tidak ada jurnal ganda.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/tagihan.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): terbit tagihan"`

### Task 3: Terima pembayaran dan void

**Files:** Modify `tagihan.ts`, `tagihan.test.ts`

**Interfaces:**
```ts
export function terimaPembayaran(db: Client, p: { id: string; tagihanId: number; kas: number; nominal: number; tanggal: string; lampiranId: string; oleh: string; hariIni: string }): Promise<{ sisa: number; sudahAda: boolean }>;
export function voidKwitansi(db: Client, p: { transaksiId: string; alasan: string; oleh: string; hariIni: string }): Promise<void>;
export function voidTagihan(db: Client, p: { tagihanId: number; alasan: string; oleh: string; hariIni: string }): Promise<void>;
```
Penerimaan: jenis `terima_tagihan`, Dr kas / Cr 1003, satu baris `akt_alokasi`. Cek sisa di dalam transaksi tulis. Setelah tiap perubahan: `invoice_sewa.tanggal_pembayaran` = tanggal bila sisa 0, `NULL` bila tidak. Jenis `denda` yang lunas mengisi `sanksi_penghuni.dibayar_pada` (nomor `DND-<id>`).

- [ ] **Step 1: Tes gagal**
  - dua cicilan 1.000.000 + 2.050.000 pada tagihan 3.050.000 → sisa 0, `tanggal_pembayaran` terisi.
  - nominal > sisa → `INVALID`; `Promise.allSettled` dua cicilan 2.000.000 pada sisa 3.050.000 → tepat satu berhasil.
  - `kas` bukan akun `kas_bank` → `INVALID`; tanpa lampiran → `INVALID`.
  - id sama diulang → `sudahAda: true`, alokasi satu.
  - void kwitansi terakhir → sisa kembali, `tanggal_pembayaran` `NULL`.
  - void tagihan yang masih punya kwitansi aktif → ditolak; tanpa kwitansi → semua jurnal `TAG-<nomor>*` terbalik, `void_pada` di `akt_tagihan` dan `invoice_sewa`.
- [ ] **Step 2:** perintah Task 2 → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): cicilan dan void"`

### Task 4: DP dan deposit jaminan

**Files:** Create `src/lib/akuntansi/titipan.ts`, `titipan.test.ts`

**Interfaces:**
```ts
export function terimaDp(tx: Transaction, p: { noInv: string; noKamar: string; kas: number; nominal: number; tanggal: string; lampiranId: string; oleh: string }): Promise<void>; // id DP-<noInv>
export function potongDp(tx: Transaction, p: { tagihanId: number; idPenghuni: string; tanggal: string; oleh: string }): Promise<number>; // nominal terpotong
export function terimaDepositBaru(db: Client, p: { noBooking: string; nominal: number; kas: number; tanggal: string; lampiranId: string; oleh: string }): Promise<void>; // id DEP-<noBooking>
export function potongDeposit(tx: Transaction, p: { kkId: number; idPenghuni: string; tanggal: string; oleh: string; nominal: number; kerusakan: number }): Promise<void>; // id DEPPOT-<kkId>
export function kembalikanDepositBaru(db: Client, p: { kkId: number; kas: number; tanggal: string; lampiranId: string; oleh: string }): Promise<void>; // id DEPKEM-<kkId>
```
`potongDp`: DP = `invoice_dp` tidak void milik penghuni yang belum habis; dipakai = jumlah jurnal `DPPAKAI-<noInv>*` aktif; potong `min(sisa DP, sisa tagihan)` → Dr 2004 / Cr 1003 + alokasi, id `DPPAKAI-<noInv>-<tagihanId>`. `potongDeposit` melunasi tagihan terbuka dari yang tertua (Dr 2005 / Cr 1003 + alokasi); `kerusakan` → Dr 2005 / Cr 4005. Terima deposit juga mengisi `booking.deposit`.

- [ ] **Step 1: Tes gagal**
  - DP 500.000 lalu tagihan 1.000.000 → dipotong sekali (panggilan kedua 0), sisa 500.000, saldo 2004 milik DP = 0.
  - DP 1.200.000 pada tagihan 1.000.000 → terpotong 1.000.000, tagihan berikutnya memakai 200.000.
  - deposit 700.000, tunggakan 300.000, kerusakan 100.000 → sisa saldo 2005 = 300.000; pengembalian 300.000 → 0; kedua kali ditolak.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/titipan.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): DP dan deposit"`

### Task 5: Terbit sewa dari hitungan yang sudah ada

**Files:** Create `src/lib/akuntansi/terbit-sewa.ts`, `terbit-sewa.test.ts`

**Interfaces:**
- Consumes: `previewPembayaranSewa(values, ctx).raw` (angka, `noInv`), `terbitTagihan`, `potongDp`, `terimaPembayaran`, `terimaDp`
- Produces:
```ts
export function terbitSewa(db: Client, raw: RawSewa, p: { idPenghuni: string; oleh: string; tanggal: string; bayar?: { id: string; kas: number; nominal: number; lampiranId: string } }): Promise<{ tagihanId: number; sisa: number }>;
export function catatDp(db: Client, raw: RawDp, p: { oleh: string; tanggal: string; kas: number; lampiranId: string }): Promise<void>;
export function periodeBerikutnya(db: Client, idPenghuni: string): Promise<string | null>; // max periode_akhir invoice_sewa tidak void
```
`terbitSewa` dalam satu transaksi: cek tumpang tindih terhadap `invoice_sewa` tidak void → `INSERT invoice_sewa` (kolom sama dengan `pembayaran-sewa.ts`) → `terbitTagihan` → `potongDp`. Pembayaran langsung dijalankan sesudahnya lewat `terimaPembayaran`. `catatDp` menulis `invoice_dp` + `terimaDp`.

- [ ] **Step 1: Tes gagal:** periode tumpang tindih dengan tagihan **belum lunas** ditolak; bayar penuh → `sisa` 0; tanpa bayar → `tanggal_pembayaran` `NULL`; `periodeBerikutnya` mengembalikan akhir tagihan belum lunas.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/terbit-sewa.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): terbit sewa"`

### Task 6: API dan tab Tagihan

**Files:** Create `src/app/api/ops/keuangan/tagihan/route.ts`, `src/components/keuangan/TagihanPanel.tsx`, `FormTagihan.tsx`; Modify `src/lib/akuntansi/http.ts`, `KeuanganPanel.tsx`, `src/app/(ops)/ops/keuangan/page.tsx`, `nav-sections.ts`, `playwright.config.ts` (env `BUKU_BARU: '1'`); Test `e2e/keuangan.spec.ts`

**Interfaces:**
- `jagaPenghuni(): Promise<SessionUser | NextResponse>` (owner, admin, finance; 409 bila `!bukuBaru()`)
- `GET` → `{ tagihan, penghuni, akunKas, booking, pengembalian }`; `POST { aksi: 'sewa'|'dp'|'lain'|'bayar'|'void_kwitansi'|'void_tagihan'|'deposit_terima'|'deposit_kembali', ... }` dengan skema zod per aksi.
- Admin hanya melihat tab Tagihan; Finance dan Owner semua tab.

Form: pilih penghuni → tagihan terbukanya tampil; nominal terisi sisa dan `max` = sisa; periode awal terisi `periodeBerikutnya`; ringkasan kalimat sebelum simpan; tombol terkunci selama proses.

- [ ] **Step 1: Tes e2e gagal:** admin menerbitkan sewa tanpa bayar → baris "Belum lunas"; bayar sebagian → "Cicilan" dengan sisa benar; bayar sisa → "Lunas"; nominal di atas sisa ditolak; admin tidak melihat tab Buku; peran `sales` dapat 403 dari `GET`.
- [ ] **Step 2:** `E2E_CHANNEL=msedge npx playwright test e2e/keuangan.spec.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS; lalu `npm run typecheck` dan `npx playwright test` penuh (pastikan `BUKU_BARU` tidak merusak tes lain)
- [ ] **Step 5:** `git commit -m "feat(keuangan): tab tagihan"`

### Task 7: Invoice belum lunas, cicilan, dan kwitansi

**Files:** Modify `src/lib/invoice/template.ts`, `index.ts`; Test `src/lib/invoice/template-status.test.ts`

**Interfaces:**
```ts
renderInvoiceSewa(inv, voidAlasan?, bayar?: { dibayar: number; sisa: number }): string
renderKwitansi(inv, k: { nomor: string; nominal: number; tanggal: string; sisa: number }): string   // nomor <noInv>-B<n>
kirimKwitansi(noInv: string, transaksiId: string): Promise<HasilKirimInvoice>
```
Status: `dibayar = 0` "BELUM LUNAS", `sisa > 0` "CICILAN", selain itu tampilan sekarang. Email: lunas langsung → invoice lunas; belum lunas → invoice; tiap cicilan → kwitansi (dipanggil dari route, gagal kirim tidak membatalkan).

- [ ] **Step 1: Tes gagal:** tanpa `bayar` keluaran sama persis dengan sekarang; `{dibayar:0,sisa:100}` memuat "BELUM LUNAS"; kwitansi memuat nomor `-B1`, nominal, sisa.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/invoice/template-status.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(invoice): status cicilan dan kwitansi"`

### Task 8: Sambungan modul lain

**Files:** Modify `src/app/api/ops/verifikasi-bukti/route.ts`, `src/lib/poin/layanan.ts`, `src/app/api/ops/admin/approval-kondisi/route.ts`, `src/lib/tunggakan.ts`, `src/lib/pengingat/db.ts` + pesan; Test `src/lib/tunggakan.test.ts` (ada atau baru), `src/lib/poin/*.test.ts` yang menguji sanksi

Semua di balik `bukuBaru()`; jalur lama tidak berubah saat mati.

| Tempat | Perilaku baru |
|---|---|
| verifikasi bukti | `terimaPembayaran` ke tagihan milik `invoice_sewa_id`; nominal default sisa, akun kas wajib; bukti (`file_url`) jadi lampiran |
| `sisipSanksi` denda > 0 | `terbitTagihan` nomor `DND-<sanksiId>` di transaksi yang sama |
| sanksi dibatalkan atau catatan di-void | `voidTagihan`; ditolak bila sudah ada pembayaran |
| `hitungTunggakan` | jumlah sisa semua tagihan + prorata hari sesudah `periodeBerikutnya` yang belum ditagih (tenggang 7 hari) |
| approval check-out | prorata > 0 diterbitkan sebagai tagihan sewa, lalu `potongDeposit` |
| pengingat Web App | pesan menyebut sisa bila periode sesudah jatuh tempo sudah ditagih dan dicicil |

- [ ] **Step 1: Tes gagal:** tunggakan = sisa tagihan + prorata tanpa menghitung periode dua kali; sanksi denda membuat tagihan; void catatan membatalkan tagihannya; dengan `BUKU_BARU` kosong tes lama tetap lulus.
- [ ] **Step 2:** `npm test` → FAIL pada tes baru
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npx playwright test` → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): sambungkan bukti, denda, checkout, pengingat"`

## Selesai kalau

Lunas langsung, dua cicilan sampai lunas, nominal berlebih ditolak, DP terpotong sekali, void kwitansi, tagihan ganda ditolak; di tiap kasus saldo 1003 milik tagihan sama dengan sisanya.
