# Keuangan 1: Fondasi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menu `/ops/keuangan` yang mencatat uang keluar, uang masuk umum, dan pindah kas ke jurnal berpasangan baru, dengan kelola akun dan Buku (jurnal umum, buku besar, neraca saldo).

**Architecture:** Skema `akt_*` masuk lewat migrasi `004`. Semua penulisan jurnal lewat satu modul `src/lib/akuntansi/posting.ts`; fungsi-fungsinya menerima `Client` libSQL supaya bisa diuji tanpa server. API dan halaman hanya lapisan tipis di atasnya. Berdampingan dengan menu lama.

**Tech Stack:** Next.js (App Router), TypeScript, libSQL, zod, `node:test` lewat `tsx`, Playwright.

**Spec:** [../specs/2026-12-14-keuangan-design.md](../specs/2026-12-14-keuangan-design.md)

## Global Constraints

- Nominal rupiah bulat (integer). Tanggal `YYYY-MM-DD`, "hari ini" dihitung WIB.
- Total debit = total kredit per transaksi; `akt_transaksi_timpang` selalu kosong.
- Input manual wajib berlampiran. Transaksi dan jurnal tidak diubah atau dihapus; koreksi lewat jurnal pembalik beralasan.
- Pengguna tidak pernah memilih debit/kredit; sumber dana hanya akun `kas_bank = 1`, "Belum dibayar", atau "Uang pribadi pemilik".
- Teks tampilan bahasa Indonesia, pendek.
- Akses: Owner dan Finance. `saldo_awal` hanya Owner.
- Tidak ada dependensi baru.
- **Jangan menulis ke database aktif.** `.env.local` menunjuk Turso yang dipakai; uji hanya dengan berkas sementara atau `e2e/.tmp/uji.db`. `npm run migrate -- --commit` ke database aktif hanya atas perintah pemilik.

## Review Focus

- Klik Simpan dua kali / kirim ulang: satu transaksi saja (Task 3).
- Pembatalan uang masuk yang membuat kas minus: ditolak (Task 3).
- Tanggal di periode terkunci atau masa depan: ditolak (Task 3).
- Nominal 0, negatif, pecahan, atau teks "Rp1.500.000" sampai ke server: hanya integer > 0 yang diterima (Task 2).
- Membatalkan transaksi yang sudah dibatalkan, atau membatalkan pembalik: ditolak (Task 3).

## Berkas

| Berkas | Tugas |
|---|---|
| `db/migrasi/004_akuntansi.sql` | skema dan COA (pindahan dari `db/rancangan/akuntansi-baru.sql`) |
| `src/lib/akuntansi/jenis.ts` | jenis transaksi → baris jurnal dan ringkasan; tanpa database |
| `src/lib/akuntansi/posting.ts` | simpan dan batalkan transaksi |
| `src/lib/akuntansi/akun.ts` | kelola akun |
| `src/lib/akuntansi/buku.ts` | jurnal umum, buku besar, neraca saldo |
| `src/lib/akuntansi/db-uji.ts` | database sementara untuk tes |
| `src/app/api/ops/keuangan/{transaksi,akun,buku}/route.ts` | API |
| `src/app/(ops)/ops/keuangan/page.tsx` | halaman dan penjaga peran |
| `src/components/keuangan/{KeuanganPanel,FormTransaksi,DaftarTransaksi,AkunPanel,BukuPanel}.tsx` | tampilan |
| `src/components/module-icons.tsx`, `src/components/nav-sections.ts` | menu |
| `e2e/keuangan.spec.ts` | uji ujung ke ujung |

---

### Task 1: Migrasi skema

**Files:**
- Create: `db/migrasi/004_akuntansi.sql` (pindahkan `db/rancangan/akuntansi-baru.sql`, ganti komentar kepala "RANCANGAN…")
- Create: `src/lib/akuntansi/db-uji.ts`
- Modify: `src/lib/db/migrasi.test.ts`, spec (tautan "Rancangan:" ke berkas baru)

**Interfaces:**
- Produces: `dbUji(): Promise<Client>`, yaitu berkas libSQL di `os.tmpdir()` yang sudah dimigrasi. Bukan `:memory:`, karena `db.transaction()` membuka koneksi lain dan melihat database kosong.

- [ ] **Step 1: Tulis tes** di `migrasi.test.ts`

```ts
test('skema akuntansi: 51 akun, akun sistem tidak bisa dihapus', async () => {
  const db = createClient({ url: ':memory:' });
  await migrasi(db);
  assert.equal(Number((await db.execute('SELECT count(*) c FROM akt_akun')).rows[0].c), 51);
  await assert.rejects(db.execute('DELETE FROM akt_akun WHERE kode = 2004'), /terpakai/);
});
```

- [ ] **Step 2:** `npm test` → FAIL, `no such table: akt_akun`.
- [ ] **Step 3:** Pindahkan berkas SQL. Di tes "database lama…", tambahkan tabel `akt_*` ke daftar tabel yang diharapkan (urut nama). Buat `db-uji.ts`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(keuangan): skema akuntansi baru`

### Task 2: Jenis transaksi ke baris jurnal

**Files:**
- Create: `src/lib/akuntansi/jenis.ts`, `src/lib/akuntansi/jenis.test.ts`

**Interfaces:**
- Produces:

```ts
type Sumber = number /* kode kas/bank */ | 'belum_dibayar' | 'pribadi';
type InputTransaksi =
  | { jenis: 'beban'; akun: number; sumber: Sumber; nominal: number }
  | { jenis: 'bayar_utang'; akun: number; kas: number; nominal: number }
  | { jenis: 'cicilan_pinjaman'; kas: number; pokok: number; bunga: number }
  | { jenis: 'prive'; kas: number; nominal: number }
  | { jenis: 'modal'; akun: 3001 | 3002; kas: number; nominal: number }
  | { jenis: 'pinjaman'; kas: number; nominal: number }
  | { jenis: 'pendapatan_lain'; akun: number; kas: number; nominal: number }
  | { jenis: 'pindah_kas'; dari: number; ke: number; nominal: number }
  | { jenis: 'saldo_awal'; kas: number; nominal: number };
export const skemaTransaksi: z.ZodType<InputTransaksi>;
export type Baris = { akun: number; debit: number; kredit: number };
export function susunBaris(i: InputTransaksi): Baris[];
export function ringkasan(i: InputTransaksi, nama: (kode: number) => string): string;
```

Jurnal (Dr / Cr): `beban` akun / kas, atau 2001 bila `belum_dibayar`, atau 3002 bila `pribadi`; `bayar_utang` akun / kas; `cicilan_pinjaman` 2501 dan 5010 / kas; `prive` 3003 / kas; `modal` kas / akun; `pinjaman` kas / 2501; `pendapatan_lain` kas / akun; `pindah_kas` ke / dari; `saldo_awal` kas / 3001.

- [ ] **Step 1: Tulis tes**

```ts
test('beban belum dibayar masuk utang usaha', () => {
  assert.deepEqual(susunBaris({ jenis: 'beban', akun: 5001, sumber: 'belum_dibayar', nominal: 500000 }),
    [{ akun: 5001, debit: 500000, kredit: 0 }, { akun: 2001, debit: 0, kredit: 500000 }]);
});
test('cicilan tanpa bunga tidak membuat baris nol', () => {
  assert.equal(susunBaris({ jenis: 'cicilan_pinjaman', kas: 1002, pokok: 1000000, bunga: 0 }).length, 2);
});
test('nominal harus integer lebih dari nol', () => {
  for (const nominal of [0, -1, 1.5, 'Rp1.500.000'])
    assert.equal(skemaTransaksi.safeParse({ jenis: 'prive', kas: 1002, nominal }).success, false);
});
test('pindah kas ke akun yang sama ditolak', () => {
  assert.equal(skemaTransaksi.safeParse({ jenis: 'pindah_kas', dari: 1001, ke: 1001, nominal: 1 }).success, false);
});
```

Tambah satu tes seimbang: untuk tiap jenis, jumlah debit = jumlah kredit.

- [ ] **Step 2:** `npm test` → FAIL, modul tidak ada.
- [ ] **Step 3:** Implementasikan. `ringkasan` menghasilkan kalimat seperti `"Beban Listrik Rp500.000. Bank Operasional berkurang Rp500.000."`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(keuangan): jenis transaksi ke baris jurnal`

### Task 3: Simpan dan batalkan

**Files:**
- Create: `src/lib/akuntansi/posting.ts`, `src/lib/akuntansi/posting.test.ts`

**Interfaces:**
- Consumes: `skemaTransaksi`, `susunBaris` (Task 2); `dbUji` (Task 1).
- Produces:

```ts
export class AkuntansiError extends Error { kode: 'INVALID' | 'MIRIP' | 'TERKUNCI' | 'KAS_MINUS' | 'SUDAH_BATAL' }
export interface Meta { id: string /* UUID dari form */; tanggal: string; keterangan: string; lampiranId: string; oleh: string; hariIni: string; tetapSimpan?: boolean }
export function catatTransaksi(db: Client, input: InputTransaksi, meta: Meta): Promise<{ id: string; sudahAda: boolean }>;
export function batalkanTransaksi(db: Client, id: string, p: { alasan: string; oleh: string; hariIni: string }): Promise<{ idPembalik: string }>;
export function saldoAkun(db: Client | Transaction, kode: number): Promise<number>; // positif searah saldo_normal
```

Aturan: akun harus ada, aktif, dan sesuai peran (`akun` beban berkelompok Beban; kas `kas_bank = 1`; `bayar_utang` Liabilitas selain 2004, 2005, 2009; `pendapatan_lain` Pendapatan selain 4001, 4005, 4901). Pembalik bertanggal `hariIni`, baris debit-kredit ditukar, `membalik_id` terisi. Pemeriksaan kas minus memakai saldo total sesudah insert, di dalam satu transaksi `write`.

- [ ] **Step 1: Tulis tes.** Data awal: `saldo_awal` kas 1002 Rp1.000.000, `hariIni = '2026-12-14'`.

| Tes | Assertion |
|---|---|
| `beban tersimpan seimbang` | `saldoAkun(1002) === 500000`, `saldoAkun(5001) === 500000`, `akt_transaksi_timpang` kosong |
| `id yang sama tidak tersimpan dua kali` | panggilan kedua `sudahAda === true`, jumlah baris jurnal tetap |
| `mirip ditolak kecuali dikonfirmasi` | id lain, tanggal/jenis/akun/nominal sama → `kode 'MIRIP'`; dengan `tetapSimpan: true` berhasil |
| `kas tidak boleh minus` | prive 2.000.000 → `'KAS_MINUS'`, tidak ada baris tersisa |
| `batalkan pemasukan yang sudah terpakai ditolak` | batalkan `saldo_awal` setelah beban → `'KAS_MINUS'` |
| `pembatalan membalik saldo` | `saldoAkun(5001) === 0`, alasan tersimpan |
| `tidak bisa batal dua kali atau batal pembalik` | `'SUDAH_BATAL'` |
| `periode terkunci dan masa depan ditolak` | isi `akt_periode_tutup('2026-11')`; tanggal `2026-11-30` → `'TERKUNCI'`; `2026-12-15` → `'INVALID'` |
| `tanpa lampiran ditolak` | `lampiranId: ''` → `'INVALID'` |
| `akun salah peran ditolak` | beban dengan `akun: 1003` → `'INVALID'` |
| `saldo awal hanya sekali per akun kas` | kedua kalinya → `'INVALID'` |

- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementasikan dengan `db.transaction('write')`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(keuangan): simpan dan batalkan transaksi`

### Task 4: Kelola akun

**Files:**
- Create: `src/lib/akuntansi/akun.ts`, `src/lib/akuntansi/akun.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Akun { kode: number; nama: string; kelompok: 'Aset'|'Liabilitas'|'Ekuitas'|'Pendapatan'|'Beban'; arusKas: 'Operasi'|'Investasi'|'Pendanaan'; kasBank: boolean; aktif: boolean; sistem: boolean; indukKode: number | null; terpakai: boolean }
export function listAkun(db: Client): Promise<Akun[]>;
export function tambahAkun(db: Client, p: Pick<Akun,'nama'|'kelompok'|'arusKas'|'kasBank'>): Promise<number>;
export function ubahAkun(db: Client, kode: number, p: Partial<Pick<Akun,'nama'|'kelompok'|'arusKas'|'kasBank'|'aktif'>>): Promise<void>;
export function hapusAkun(db: Client, kode: number): Promise<void>;
```

Kode diisi sistem (keputusan rencana ini): nomor terbesar di rentangnya + 1. Aset 1000-1499, Aset dengan arus Investasi 1500-1590, Liabilitas 2000-2499, Liabilitas Pendanaan 2500-2999, Ekuitas 3000-3999, Pendapatan 4000-4899, Beban 5000-5999. `saldo_normal`: Aset dan Beban Debit, lainnya Kredit. Galat trigger dan nama ganda dilempar sebagai `AkuntansiError('INVALID')` dengan pesan yang bisa dibaca.

- [ ] **Step 1: Tulis tes:** `akun beban baru mendapat kode 5015`; `akun kas baru mendapat kode 1007`; `nama ganda ditolak` (beda huruf besar juga); `akun sistem tidak bisa dihapus atau dinonaktifkan`; `akun berjurnal hanya bisa diganti nama atau dinonaktifkan`; `akun kosong bisa dihapus`; `akun nonaktif ditolak catatTransaksi`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementasikan. Nama ganda dicek `lower(nama)`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(keuangan): kelola daftar akun`

### Task 5: Data Buku

**Files:**
- Create: `src/lib/akuntansi/buku.ts`, `src/lib/akuntansi/buku.test.ts`

**Interfaces:**
- Produces:

```ts
export function jurnalUmum(db: Client, p: { dari: string; sampai: string }): Promise<{ id: string; tanggal: string; jenis: string; keterangan: string; lampiranId: string; oleh: string; membalikId: string | null; dibatalkan: boolean; baris: { akun: number; nama: string; debit: number; kredit: number }[] }[]>;
export function bukuBesar(db: Client, kode: number, p: { dari: string; sampai: string }): Promise<{ saldoAwal: number; saldoAkhir: number; baris: { id: string; tanggal: string; keterangan: string; debit: number; kredit: number; saldo: number }[] }>;
export function neracaSaldo(db: Client, sampai: string): Promise<{ baris: { kode: number; nama: string; debit: number; kredit: number }[]; totalDebit: number; totalKredit: number }>;
```

Neraca saldo: satu kolom per akun menurut tanda saldo bersih; akun bersaldo nol tidak ditampilkan.

- [ ] **Step 1: Tulis tes** dengan tiga transaksi lintas dua bulan: `saldo awal buku besar memuat bulan sebelumnya`; `saldo berjalan baris terakhir = saldoAkhir`; `neraca saldo seimbang`; `transaksi yang dibatalkan bertanda dibatalkan`.
- [ ] **Step 2-4:** `npm test` FAIL → implementasi → PASS.
- [ ] **Step 5: Commit** `feat(keuangan): jurnal umum, buku besar, neraca saldo`

### Task 6: API, halaman, dan form transaksi

**Files:**
- Create: `src/app/api/ops/keuangan/transaksi/route.ts`, `src/app/(ops)/ops/keuangan/page.tsx`, `src/components/keuangan/KeuanganPanel.tsx`, `src/components/keuangan/FormTransaksi.tsx`, `e2e/keuangan.spec.ts`
- Modify: `src/components/module-icons.tsx` (`NAV_KEUANGAN = { href: '/ops/keuangan', label: 'Keuangan' }`), `src/components/nav-sections.ts` (grup Keuangan, bila `canFinance`)

**Interfaces:**
- Consumes: Task 2-5.
- Produces: `GET ?dari&sampai` → `{ transaksi, akun }`; `POST { id, tanggal, keterangan, lampiranId, input, tetapSimpan? }` → `{ id }`; `POST { aksi: 'batalkan', id, alasan }`. Status: 401/403 peran; 400 `INVALID`, `TERKUNCI`, `KAS_MINUS`; 409 `MIRIP`, `SUDAH_BATAL`. Body galat `{ error, kode }`.

Pola penjaga mengikuti `src/app/api/ops/admin/aset-tetap/route.ts`. Catat `writeAudit` pada simpan dan batal. Halaman mengikuti `aset-tetap/page.tsx`.

Form: tiga tombol (Uang keluar, Uang masuk, Pindah kas) → pilih kejadian → hanya field kejadian itu. Saldo awal hanya tampil untuk Owner. Akun dipilih dari daftar yang sudah disaring. Tanggal `GlassDateField` dengan batas hari ini. Nominal tampil berformat rupiah, dikirim integer. Lampiran wajib lewat `/api/ops/upload` `kind=nota` (JPG/PNG, 2 MB) dengan pratinjau; yang dikirim `fileId`. Di atas tombol Simpan tampil `ringkasan(...)`. `id` = `crypto.randomUUID()` saat form dibuka, diganti setelah sukses. Simpan terkunci selama proses. Balasan `MIRIP` memunculkan konfirmasi.

- [ ] **Step 1: Tulis e2e** (`dev_role` lewat cookie, seperti `e2e/alur.spec.ts`)

| Tes | Assertion |
|---|---|
| `admin ditolak` | POST dengan `dev_role=admin` → 403 |
| `saldo awal hanya owner` | `dev_role=finance` → 403 |
| `catat beban lewat layar` | isi saldo awal lewat API, lalu di layar: Uang keluar → Beban, pilih Beban Listrik, Bank Operasional, 500000, unggah PNG, Simpan → ringkasan tampil sebelum simpan, pesan berhasil sesudahnya |
| `tanpa lampiran` | tombol Simpan nonaktif |
| `lebar ponsel` | 390px tanpa scroll horizontal, tanpa pelanggaran aksesibilitas kritis |

- [ ] **Step 2:** `npx playwright test e2e/keuangan.spec.ts` → FAIL (404).
- [ ] **Step 3:** Implementasikan.
- [ ] **Step 4:** `npx playwright test e2e/keuangan.spec.ts` dan `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(keuangan): menu dan form transaksi`

### Task 7: Daftar transaksi dan pembatalan

**Files:**
- Create: `src/components/keuangan/DaftarTransaksi.tsx`
- Modify: `KeuanganPanel.tsx`, `FormTransaksi.tsx` (prop `isiAwal`), `e2e/keuangan.spec.ts`

Daftar per bulan: tanggal, keterangan, nominal, sumber dana, tautan lampiran (`r2_…` → `/api/ops/berkas/<id>`, selain itu tautan Drive). "Batalkan dan isi ulang": minta alasan, batalkan, buka form terisi data lama dengan `id` baru dan lampiran yang sama.

- [ ] **Step 1: Tulis e2e** `batalkan dan isi ulang`: transaksi lama bertanda Dibatalkan, form terisi nominal lama.
- [ ] **Step 2-4:** FAIL → implementasi → PASS.
- [ ] **Step 5: Commit** `feat(keuangan): daftar dan pembatalan transaksi`

### Task 8: Tab Buku dan kelola akun

**Files:**
- Create: `src/app/api/ops/keuangan/akun/route.ts`, `src/app/api/ops/keuangan/buku/route.ts`, `src/components/keuangan/BukuPanel.tsx`, `src/components/keuangan/AkunPanel.tsx`
- Modify: `KeuanganPanel.tsx` (tab Transaksi | Buku | Akun), `e2e/keuangan.spec.ts`

**Interfaces:**
- Produces: `akun`: `GET`, `POST` (tambah), `PUT { kode, ...ubahan }`, `DELETE { kode }`. `buku`: `GET ?lihat=jurnal|besar|neraca&dari&sampai&akun`. Peran dan status sama seperti Task 6.

Tombol Hapus hanya tampil untuk akun tidak terpakai dan bukan sistem; Nonaktifkan untuk yang bukan sistem.

- [ ] **Step 1: Tulis e2e:** `tambah akun lalu muncul di form beban`; `neraca saldo menampilkan total debit = total kredit`; `admin ditolak di API akun dan buku` (403).
- [ ] **Step 2-4:** FAIL → implementasi → PASS.
- [ ] **Step 5:** `npm test`, `npm run typecheck`, `npx playwright test` seluruhnya → PASS. **Commit** `feat(keuangan): buku dan kelola akun`

---

## Sesudah rencana ini

Database aktif belum punya tabel `akt_*`. Penerapannya (`npm run migrate -- --commit`, setelah cadangan baru) menunggu perintah pemilik. Deploy tidak menjalankan migrasi otomatis (tidak ada kait di `package.json` atau `vercel.json`), jadi halaman Keuangan yang sudah terpasang akan galat sampai migrasi dijalankan.

## Keputusan yang diambil di rencana ini

1. Ada jenis "Saldo awal" (Owner, sekali per akun kas). Tanpa itu penjaga kas minus menolak semua pengeluaran.
2. Kode akun baru diisi sistem.
3. Deposit, sewa, denda, pembelian barang dan aset, biaya dibayar di muka, dan setor pajak penjualan lewat rencana 2-4. Setor pajak sudah bisa lewat "Bayar utang".
4. Tab Tagihan, Tutup bulan, dan Laporan belum ada di rencana ini.
