# Keuangan 5: Peralihan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Semua riwayat ada di buku baru dengan nol selisih, semua program membaca sistem baru, menu lama mati.

**Architecture:** Satu saklar, `BUKU_BARU=1`, di dua aplikasi. Pembaca dashboard memakai adapter berbentuk lama di atas `akt_*`. Penyalinan dilatih dulu pada salinan cadangan; hari peralihan dijalankan pemilik.

**Tech Stack:** Next.js, libSQL, node:test, Playwright; Teman Rara: Next.js di Cloudflare, Drizzle, vitest.

**Spec:** [desain menu Keuangan](../specs/2026-12-14-keuangan-design.md), [cakupan](2026-12-14-keuangan-cakupan.md).

**Prasyarat:** Keuangan 2, 3, 4 selesai.

## Global Constraints

- Agen tidak menulis ke database aktif. `migrate --commit` dan `salin-riwayat --commit` di aktif hanya dijalankan pemilik.
- Nol selisih: mutasi per akun per bulan, laporan per bulan, dan total/dibayar/sisa per penghuni.
- Tabel lama tidak dihapus.
- Skrip berhenti total pada data yang tidak dikenal; tidak menebak.

## Keputusan pemilik (2026-12-14)

1. 3 invoice bertanda lunas tanpa catatan pembayaran: dianggap lunas.
2. Nama penghuni di keterangan jurnal lama diganti `id_penghuni` saat disalin.
3. DP lama: skrip menampilkan daftarnya, pemilik menandai yang sudah terpakai.
4. Data tabel lama disalin ke tabel baru dalam format baru dengan **nol kesalahan**. Jalan mundur (matikan `BUKU_BARU`) hanya selama belum ada input baru; sesudah itu perbaiki maju, tanpa skrip salin balik.

## Arti "nol kesalahan"

Penyalinan **hanya disimpan bila semua pemeriksaan ini lolos**; satu gagal, tidak ada yang tersimpan (tabel `akt_*` tidak bisa diubah, jadi salah salin tidak boleh sampai tersimpan):

1. Tiap baris `jurnal_transaksi` punya tepat satu `LAMA-<id>` dengan tanggal, akun (sesudah dipetakan), nominal, kategori, dan keterangan (sesudah nama diganti) yang sama. Tidak ada `LAMA-` tanpa baris asal.
2. Mutasi per akun per bulan sama.
3. Total, dibayar, dan sisa tiap penghuni sama.
4. `akt_transaksi_timpang` kosong.

Laporan per bulan lama vs baru diperiksa di latihan (Task 6) dan hari peralihan (Task 7). Kesalahan yang sudah ada di data lama tersalin apa adanya; itu dikoreksi lewat penyesuaian, bukan diubah saat menyalin.

## Review Focus

- Skrip penyalinan dijalankan dua kali atau terputus di tengah: tidak ada data ganda atau setengah.
- Data baru yang tercatat di sistem lama antara latihan dan hari peralihan: ikut tersalin, kode akun baru menghentikan skrip.
- Teman Rara sudah `BUKU_BARU` sementara Web App belum (atau sebaliknya): penghuni tidak melihat tunggakan palsu.
- Void tagihan lama sesudah peralihan: jurnal riwayatnya benar-benar terbalik.
- Form lama masih terbuka di browser saat saklar dinyalakan: kiriman ditolak server, bukan cuma menunya disembunyikan.

---

### Task 1: Salin jurnal untuk semua kemungkinan data

**Files:** Modify `src/lib/akuntansi/salin.ts`, `salin.test.ts`, `scripts/salin-riwayat.ts`

`PETA_AKUN` ditambah: 1170→1005, 1901→1591, 1903→1593, 1904→1592, 4102→4005, 6101/6103/6104→5007, dan setiap kode `coa` lain yang muncul di jurnal aktif (daftar dari dry-run, disetujui pemilik). 2104 dengan `grup_id` `DEP-`, `DEPKEM-`, `DEPPOT-`, `DENDA-` → 2005; selain itu tetap aturan DP → 2004. Keterangan: nama dari `occupancy_history`, `invoice_sewa`, `invoice_dp`, `booking` diganti `id_penghuni` (keputusan 2). Dry-run juga mencetak kode akun tak dikenal beserta nama dan jumlah barisnya.

Pemeriksaan 1 dan 2 (`bandingkanBaris`, `bandingkan`) dijalankan **di dalam transaksi penyalinan, sebelum commit**; sekarang skrip baru membandingkan sesudah commit.

- [ ] **Step 1: Tes gagal:** pemeriksaan gagal (nominal salinan diubah lewat kait uji) → `akt_transaksi` tetap kosong; dua baris bertukar tanggal di bulan yang sama tertangkap `bandingkanBaris`; tiap pasangan di atas; deposit jaminan 2104 ber-`grup_id` `DEP-x` → 2005; nama tidak tersisa di `akt_transaksi.keterangan`; `bandingkan` tetap kosong; dijalankan dua kali `dilewati` = semua.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/salin.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): salin riwayat lengkap"`

### Task 2: Salin tagihan, pelunasan, DP, denda

**Files:** Create `src/lib/akuntansi/salin-tagihan.ts`, `salin-tagihan.test.ts`; Modify `scripts/salin-riwayat.ts`, `tagihan.ts`

```ts
export function salinTagihan(db: Client, p: { dpTerpakai: string[]; tanggal: string }): Promise<{ tagihan: number; alokasi: number; dp: number; denda: number }>;
export function bandingkanTagihan(db: Client): Promise<{ idPenghuni: string; lama: { total: number; dibayar: number }; baru: { total: number; dibayar: number } }[]>;
```
- Tiap `invoice_sewa` (termasuk void) → `akt_tagihan`; `transaksi_id` = kepala tanpa baris `TAGLAMA-<id>` (jurnalnya sudah tersalin, tidak dibuat ulang).
- Lunas (`tanggal_pembayaran` terisi) → `akt_alokasi` penuh lewat kepala `BAYARLAMA-<id>`; belum lunas tetapi ada `payment` Paid/Partial → alokasi sebesar itu.
- DP di `dpTerpakai` → kepala `DPPAKAI-<noInv>-LAMA` yang ditandai habis.
- Sanksi denda belum dibayar → `terbitTagihan` `DND-<id>` bertanggal peralihan (belum pernah dijurnal).
- `voidTagihan` untuk tagihan `TAGLAMA-`: balik semua `LAMA-<j.id>` dengan `jurnal_transaksi.grup_id` = nomor invoice; bila tidak ada, tolak dengan pesan "koreksi lewat penyesuaian".

`salinTagihan` juga satu transaksi dan memeriksa butir 3 dan 4 sebelum commit.

- [ ] **Step 1: Tes gagal:** selisih dibayar → tidak ada `akt_tagihan` tersimpan; lunas, lunas tanpa payment, cicilan lama, void, DP terpakai; `bandingkanTagihan` kosong; dijalankan dua kali tidak dobel; saldo 1003 sesudah salin = jumlah sisa semua tagihan; void tagihan lama membalik jurnal riwayatnya.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/akuntansi/salin-tagihan.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): salin tagihan lama"`

### Task 3: Dashboard dan daftar akun membaca buku baru

**Files:** Modify `src/lib/laporan/sumber.ts`, `src/lib/dashboard/source.ts`, `views/load.ts`, `views/hydrate.ts`, `views/tanggal-bayar.ts`, `kpi.ts`, `beban-dimuka-db.ts`, `src/lib/master.ts`, `src/lib/pengecualian/ambil.ts`; Test `src/lib/laporan/bentuk-lama.test.ts`

```ts
export function coaBentukLama(db: Client): Promise<{ kode: number; nama_akun: string; tipe_akun: string; saldo_normal: string; kategori_arus_kas: string; grup_laporan: string }[]>;
export function jurnalBentukLama(db: Client): Promise<{ id: string; tanggal: string; akun_debit_kode: number; akun_kredit_kode: number; nominal: number; keterangan: string; kategori: string }[]>;
```
Kode dan grup mengikuti `barisLaporan`. Transaksi lebih dari dua baris dipecah jadi pasangan yang jumlahnya sama. Saat `bukuBaru()`, semua pembaca `coa`/`jurnal_transaksi` di atas memakai dua fungsi ini. Dashboard dan `pengecualian` tidak boleh lagi menganggap setiap invoice sudah dibayar: saring `sisa = 0`.

- [ ] **Step 1: Tes gagal:** pada data hasil salin, keluaran adapter sama dengan tabel lama per (tanggal, debit, kredit, nominal) setelah dipetakan; transaksi 3 baris jadi 2 pasangan; tagihan belum lunas tidak dihitung sebagai uang masuk dashboard.
- [ ] **Step 2:** `npx tsx --env-file=.env.test --test src/lib/laporan/bentuk-lama.test.ts` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** `git commit -m "feat(dashboard): baca buku baru"`

### Task 4: Matikan menu lama

**Files:** Modify `src/lib/core/roles.ts` atau `modules/registry.ts` (satu daftar `MODUL_LAMA`), `modules/handlers/index.ts`, `api/ops/admin/{deposit,riwayat-pembayaran}/route.ts`, `verifikasi-bukti`, `nav-sections.ts`, `maintenance.ts` (tautan "Catat Pengeluaran"), `src/app/api/ops/keuangan/transaksi/route.ts`, `FormTransaksi.tsx`; Test `e2e/keuangan.spec.ts`

Saat `bukuBaru()`: `pembayaran-sewa`, `pendapatan-non-sewa`, `aktivitas-finansial`, `pengeluaran`, riwayat pembayaran, halaman Laporan Keuangan lama, dan aksi deposit/denda lama hilang dari navigasi **dan** ditolak server (410). Panel verifikasi bukti pindah ke tab Tagihan.

Sebelum `pengeluaran` dimatikan, form beban di menu baru harus bisa: menerima `woId` dari tautan joblist dan menutup WO (`selesaikanWoBiaya`), memberi nomor nota `NOTA-YYMM-Divisi-NNN` dan mengarsipkan lampiran dengan nama itu.

- [ ] **Step 1: Tes gagal:** beban dengan `woId` menutup WO dan menyimpan dokumen bernomor; tiap modul lama 410 saat `BUKU_BARU=1` dan tetap jalan saat kosong.
- [ ] **Step 2:** `E2E_CHANNEL=msedge npx playwright test` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** `git commit -m "feat(keuangan): matikan menu lama"`

### Task 5: Teman Rara

**Repo terpisah:** `D:\Web App KTD\Teman Rara\teman-rara`, branch baru dari `master`.
**Files:** `src/db/schema.ts` (view `akt_tagihan_saldo` sebagai `.existing()`), `src/lib/tenant.ts`, `src/lib/jobs.ts`, `src/app/kamar/actions.ts`, `tests/`

- Saat `BUKU_BARU`: total, dibayar, sisa, void dari view; status `lunas` bila sisa 0, `sebagian` bila dibayar > 0, selain itu aturan sekarang.
- Pengingat (kedua mode): jatuh tempo = `periode_akhir` terakhir yang **lunas** per penghuni; jadwal H-7, H-3, H-1, H, H+3, H+7 tetap; teks menyebut akhir sewa, bukan nominal invoice. Ini memperbaiki push yang sekarang tidak pernah terkirim.

- [ ] **Step 1: Tes gagal:** sewa lunas berakhir 29 Jan → pengingat 22 Jan walau tagihan berikutnya sudah terbit; cicilan tampil `sebagian` dengan sisa benar; `BUKU_BARU` kosong → tes lama lulus; invoice tanpa baris di view (belum tersalin) memakai aturan lama, bukan dianggap menunggak.
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3: Implementasi**
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS
- [ ] **Step 5:** `git commit -m "feat: baca tagihan buku baru"`

### Task 6: Latihan penuh pada salinan cadangan

**Files:** Create `scripts/latihan-peralihan.ts`

Argumen: berkas cadangan `.sql` dan berkas database baru. Urutan: pulihkan → `migrate` → `salinRiwayat` → `salinTagihan` → bandingkan mutasi, laporan 3 jenis tiap bulan (lama vs `BUKU_BARU`), total dibayar tiap penghuni. Keluar 1 bila ada selisih. Menolak URL selain `file:`.

- [ ] **Step 1:** Ambil cadangan baru (`npx tsx scripts/backup-turso.ts`, hanya membaca).
- [ ] **Step 2:** `npx tsx scripts/latihan-peralihan.ts backups/<berkas>.sql <db-sementara>` → Expected: `Selisih: 0` di ketiganya.
- [ ] **Step 3:** Jalankan lagi pada database yang sama → tidak ada tambahan.
- [ ] **Step 4:** Latihan sekali lagi pada database Turso **sementara** buatan pemilik (salinan produksi, `--remote-sementara`, menolak URL produksi). Penyalinan memakai satu transaksi jarak jauh berisi ratusan tulisan; batas waktunya belum diverifikasi dan latihan berkas lokal tidak bisa menangkapnya. Bila kena batas waktu, tulis lewat `db.batch()` per seluruh salinan, dengan pemeriksaan sebagai pernyataan yang menggagalkan batch.
- [ ] **Step 5:** Hapus database latihan (berisi data pribadi); `git commit -m "chore(keuangan): latihan peralihan"`

### Task 7: Hari peralihan (dijalankan pemilik)

**Files:** Create `docs/superpowers/runbook-peralihan-keuangan.md`

Isi, berurutan, dengan perintah PowerShell dan hasil yang diharapkan:
1. Pilih awal bulan; umumkan tidak ada input keuangan selama peralihan.
2. Cadangkan database keuangan dan inventory.
3. Buang isi uji coba: `DROP` semua tabel dan view `akt_*`, hapus baris `004` di `schema_migrations` (hanya bila menu baru pernah dipakai di aktif).
4. `npm run migrate` (periksa: 001-004 akan jalan), lalu `npm run migrate -- --commit`.
5. `npx tsx scripts/salin-riwayat.ts` → 0 masalah; lalu `--commit` → `Selisih: 0`.
6. Isi `inventory_mulai` = tanggal ini; pasang kode; setel `BUKU_BARU=1` di Vercel dan Cloudflare bersamaan.
7. Isi nilai awal stok dan alat; rekonsiliasi saldo kas dan bank terhadap rekening koran.
8. Cek: laporan bulan lalu sama dengan PDF yang sudah terkirim; 3 penghuni acak di Teman Rara; n8n dan pengingat Telegram berikutnya.
9. Jalan mundur (keputusan 4).

- [ ] **Step 1:** Tulis runbook.
- [ ] **Step 2:** Jalankan langkah 4-5 runbook pada salinan cadangan, cocokkan keluarannya dengan yang tertulis.
- [ ] **Step 3:** `git commit -m "docs: runbook peralihan"`

### Task 8: Buang kode lama (sesudah satu bulan tertutup tanpa masalah)

**Files:** Delete modul di `MODUL_LAMA`, `lib/jurnal.ts`, `lib/koreksi.ts` (bagian jurnal), `modules/edit-jurnal.ts`, `invoice/edit.ts` (jalur jurnal), `scripts/rekonsiliasi-*.ts`, cabang `!bukuBaru()`; Create `src/lib/akuntansi/penjaga-lama.test.ts`; hal sama di Teman Rara.

- [ ] **Step 1: Tes gagal:** pindai `src/` dan gagal bila ada `jurnal_transaksi`, `FROM coa`, atau `FROM payment` di luar `akuntansi/salin*.ts`.
- [ ] **Step 2:** → FAIL dengan daftar berkas
- [ ] **Step 3:** Hapus sampai daftar kosong.
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npx playwright test` → PASS
- [ ] **Step 5:** `git commit -m "chore(keuangan): buang jalur lama"`

## Selesai kalau

Latihan menghasilkan selisih nol; di produksi laporan bulan lampau tidak berubah; tidak ada lagi tulisan ke `jurnal_transaksi`; Teman Rara, n8n, dan pengingat menampilkan angka yang sama dengan menu Tagihan.
