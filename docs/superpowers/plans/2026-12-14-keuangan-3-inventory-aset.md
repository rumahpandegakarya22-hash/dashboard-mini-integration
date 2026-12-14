# Keuangan 3: Inventory dan Aset

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pembelian bahan dan alat, pemakaian, dan penyusutan menghasilkan jurnal otomatis; tiap barang dan alat punya akun sendiri.

**Architecture:** Database inventory terpisah, jadi tidak ada transaksi bersama. Inventory ditulis dulu; `sinkronInventory` membaca kejadian yang belum berjurnal dan memposting dengan id turunan (aman diulang). Dipanggil setelah tiap tulisan inventory dan saat menu Keuangan dibuka. Semua di balik `bukuBaru()`.

**Tech Stack:** Next.js, TypeScript, libSQL (dua klien), zod, node:test, Playwright.

**Spec:** [desain menu Keuangan](../specs/2026-12-14-keuangan-design.md), bagian "Pembelian stok dan alat" dan "Persediaan dan alat".

## Global Constraints

- Jangan menulis ke database aktif (keuangan maupun inventory). Uji pakai dua berkas sementara.
- Sumber dana diisi Finance; form Inventory tidak memintanya.
- Lampiran nota wajib; total nota diisi terpisah dan harus sama dengan jumlah baris.
- Penyusutan garis lurus, nilai sisa 0 untuk alat, umur diisi per alat tanpa bawaan.
- Skema inventory diubah hanya dengan `CREATE TABLE IF NOT EXISTS` / tambah kolom, seperti `ensureAlatTable`.
- Kode diperlakukan bilangan bulat rupiah: `total_cost` dibulatkan sebelum dijurnal.

## Keputusan yang diambil di rencana ini

1. Hanya kejadian inventory sesudah `inventory_mulai` (app_config, diisi saat peralihan) yang dijurnal. Sebelumnya masuk nilai awal.
2. Nilai awal stok dan alat lama dikredit ke 3004 Laba Ditahan (dulu sudah dibebankan saat dibeli), bukan ke Modal.
3. Akumulasi penyusutan alat lama dijurnal satu kali bertanggal peralihan, supaya laporan bulan lampau tidak berubah.
4. Alat yang sudah ada di Aset Tetap ditandai tertaut dan tidak dijurnal ulang.
5. Koreksi stok dan opname kurang: Dr 5013; lebih tanpa harga tidak dijurnal dan ditandai.

## Review Focus

- Jurnal gagal setelah inventory tersimpan: sinkron berikutnya mempostingnya tepat sekali.
- Pembelian diedit setelah sebagian stok dipakai: jumlah di bawah yang terpakai ditolak; selisih harga terbagi.
- Dua barang bernama mirip atau sama dengan akun yang ada: akun anak tetap bisa dibuat.
- Pemakaian stok tanpa batch berharga: tidak membuat jurnal nol, muncul di daftar "belum bernilai".
- Penyusutan dijalankan dua kali atau sesudah periode dikunci: tidak dobel, tidak gagal.

## Berkas

| Berkas | Isi |
|---|---|
| `src/lib/akuntansi/akun-anak.ts` | akun per barang dan alat |
| `src/lib/akuntansi/inventory.ts` | jurnal pembelian, pelengkapan, sinkron pemakaian, koreksi |
| `src/lib/akuntansi/susut.ts` | penyusutan alat dan aset tetap ke `akt_*` |
| `src/lib/inventory-nota.ts` | nota pembelian multi-baris di DB inventory |

---

### Task 1: Akun per barang dan alat

**Files:** Create `src/lib/akuntansi/akun-anak.ts`, `akun-anak.test.ts`

**Interfaces:**
```ts
export function pastikanAkunAnak(tx: Transaction, induk: 1004 | 1503, ref: string, nama: string): Promise<number>; // ref 'bahan:<id>' | 'alat:<id>'
```
Kode = induk × 1000 + urut (1004001). Nama bentrok → tambah ` (2)`. Ref yang sama mengembalikan kode yang sama. Induk, `saldo_normal`, `arus_kas` ikut akun induk.

- [ ] **Step 1: Tes gagal:** dua ref → 1004001, 1004002; ref sama dua kali → kode sama; dua ref bernama "Sapu" → dua akun.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/akun-anak.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): akun per barang dan alat"`

### Task 2: Nota pembelian di DB inventory

**Files:** Create `src/lib/inventory-nota.ts`, `inventory-nota.test.ts`; Modify `src/lib/inventory.ts`

**Interfaces:**
```ts
export type BarisNota = { materialId: number; jumlah: number; total: number } | { alat: { id?: number; nama: string; umurBulan: number }; jumlah: 1; total: number };
export function simpanNota(inv: Client, n: { id: string; tanggal: string; totalNota: number; lampiranId: string; oleh: string; baris: BarisNota[] }): Promise<{ sudahAda: boolean }>;
export function daftarNota(inv: Client, f?: { id?: string }): Promise<Nota[]>;
```
Tabel baru `nota_pembelian(id TEXT PRIMARY KEY, tanggal, total, lampiran_id, oleh, created_at)` dan `nota_baris(nota_id, material_id, alat_id, jumlah, total, batch_id)`; `alat_inventaris` ditambah `harga_beli, tanggal_beli, umur_bulan, aset_tetap_id`. Satu transaksi: nota, batch + mutasi PURCHASE per baris bahan (logika `postPurchase` dipecah supaya bisa dipakai di dalam `tx`), satu baris alat per unit.

- [ ] **Step 1: Tes gagal:** nota 2 bahan + 1 alat → stok bertambah, 2 batch, 1 alat berharga; total tidak sama → ditolak tanpa tulisan; alat tanpa umur → ditolak; id sama diulang → `sudahAda`.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/inventory-nota.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(inventory): nota pembelian"`

### Task 3: Jurnal pembelian, pemakaian, koreksi

**Files:** Create `src/lib/akuntansi/inventory.ts`, `inventory.test.ts`

**Interfaces:**
- Consumes: `tulisTransaksi`, `pastikanAkunAnak`, `daftarNota`
- Produces:
```ts
export function sinkronInventory(db: Client, inv: Client, oleh: string): Promise<{ diposting: number; belumBernilai: { id: number; nama: string }[] }>;
export function lengkapiPembelian(db: Client, p: { notaId: string; sumber: number | 'belum_dibayar' | 'pribadi'; tanggal: string; lampiranId: string; oleh: string; hariIni: string }): Promise<void>; // id LKP-<notaId>
export function pembelianBelumLengkap(db: Client): Promise<{ notaId: string; tanggal: string; total: number }[]>;
export function isiNilaiAwal(db: Client, inv: Client, p: { materialId?: number; alatId?: number; hargaSatuan: number; tanggalBeli?: string; umurBulan?: number; asetTetapId?: number; tanggal: string; oleh: string }): Promise<void>;
```
Jurnal:
- nota (`INV-PO-<notaId>`): Dr akun anak tiap baris / Cr 2009.
- pelengkapan: Dr 2009 / Cr kas, 2001, atau 3002.
- pemakaian (`INV-<idTransaksi>`): Dr 5013 / Cr akun anak bahan, sebesar `total_cost`.
- koreksi kurang: sama dengan pemakaian.
- nilai awal (`AWAL-bahan-<id>`, `AWAL-alat-<id>`): Dr akun anak / Cr 3004; bahan dibuatkan batch berharga tanpa menambah stok; alat: akumulasi sampai bulan sebelum `tanggal` Dr 3004 / Cr 1592.

- [ ] **Step 1: Tes gagal:** pemakaian 3 dari batch 2×10.000 + 5×12.000 → 5013 = 32.000; sinkron dua kali → jurnal tetap; kejadian sebelum `inventory_mulai` dilewati; pelengkapan membuat 2009 = 0; pelengkapan kedua ditolak; nilai awal alat 1.200.000 umur 12 dibeli 3 bulan lalu → 1592 = 300.000; alat tertaut aset tetap tanpa jurnal; pemakaian tanpa batch berharga tidak membuat jurnal dan ada di `belumBernilai`.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/inventory.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): jurnal inventory"`

### Task 4: Penyusutan dan beli aset tetap

**Files:** Create `src/lib/akuntansi/susut.ts`, `susut.test.ts`; Modify `src/lib/laporan/penyusutan.ts`, `src/lib/akuntansi/jenis.ts`, `posting.ts`

**Interfaces:**
```ts
export function susutkanAlat(db: Client, inv: Client, sampaiPeriode: string): Promise<{ diposting: number }>; // SUSUT-ALAT-<id>-<periode>: Dr 5007 / Cr 1592
export function alatBelumLengkap(inv: Client): Promise<{ id: number; nama: string }[]>;
// jenis baru InputTransaksi: { jenis: 'beli_aset'; nama; kategori; kas; nominal; umurBulan }
```
`postingPenyusutan`: saat `bukuBaru()` menulis `SUSUT-<asetId>-<periode>` (Dr 5007 / Cr 1591 Bangunan, 1594 Elektronik, 1593 Furniture, 1592 Peralatan) alih-alih `jurnal_transaksi`, mulai dari periode sesudah `penyusutan_posting` terakhir. `beli_aset` menulis Dr 1502/1503/1504/1505 / Cr kas dan baris `aset_tetap`. Periode terkunci: jurnal bertanggal awal periode terbuka berikutnya.

- [ ] **Step 1: Tes gagal:** alat 1.000.000 umur 3 → 333.333, 333.333, 333.334 lalu berhenti; dijalankan dua kali tidak dobel; periode terkunci → jurnal bertanggal awal periode terbuka berikutnya; alat tanpa harga muncul di `alatBelumLengkap`; `BUKU_BARU` kosong → `penyusutan.ts` tetap menulis jurnal lama; `beli_aset` membuat jurnal dan baris aset.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/susut.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS, lalu `npm test`
- [ ] **Step 5:** `git commit -m "feat(keuangan): penyusutan dan beli aset"`

### Task 5: Layar

**Files:** Modify `src/app/(inventory)/inventory/purchases/page.tsx`, `src/app/api/inventory/transactions/route.ts`, `opname/route.ts`, `alat/route.ts`, `src/lib/modules/handlers/pemakaian-stok.ts`, `KeuanganPanel.tsx`; Create `src/app/api/ops/keuangan/pembelian/route.ts`, `src/components/keuangan/PembelianPanel.tsx`; Test `e2e/keuangan.spec.ts`, `e2e/siapkan-db.ts` (siapkan DB inventory uji)

- Form beli (saat `bukuBaru()`): multi-baris; bahan dan alat dipilih dari daftar (tanpa teks bebas, kecuali tombol "Barang baru" dengan peringatan nama mirip); harga satuan ditampilkan; total nota; unggah nota; ringkasan sebelum simpan. Menggantikan form PURCHASE satu baris.
- Keuangan: daftar "Belum dilengkapi" dengan pilihan sumber dana, daftar "Belum bernilai" dengan isian harga awal.
- Edit pembelian dari Keuangan (`editNota(db, inv, notaId, baris)` di `akuntansi/inventory.ts`): balik jurnal lama, ubah batch, jurnal baru; jumlah < terpakai ditolak; selisih harga bagian terpakai ke 5013.
- Pemakaian stok: panggil `sinkronInventory`; `biayaKeJoblistAdmin` dilewati saat `bukuBaru()` (biaya sudah dijurnal, joblist akan mencatatnya dua kali).

- [ ] **Step 1: Tes gagal:** unit `editNota` (dua kasus di atas); e2e: beli 5 botol Rp100.000 dengan nota → muncul "Belum dilengkapi" di Keuangan → pilih Bank Operasional → hilang, saldo berkurang Rp100.000; total nota salah menolak; alur pemakaian tidak membuat work order.
- [ ] **Step 2:** `npm test` dan `E2E_CHANNEL=msedge npx playwright test e2e/keuangan.spec.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npx playwright test` → PASS
- [ ] **Step 5:** `git commit -m "feat(inventory): pembelian terhubung keuangan"`

## Selesai kalau

Beli, lengkapi, pakai, koreksi, edit, dan susut menghasilkan jurnal; saldo tiap akun anak bahan sama dengan nilai sisa batch-nya; 2009 nol setelah semua dilengkapi.
