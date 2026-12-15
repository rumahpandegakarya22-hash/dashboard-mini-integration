# Runbook hari peralihan ke buku keuangan baru

Dijalankan oleh pemilik, sekali. Semua perintah dari folder proyek `E:\dashboard-mini-integration-main` di PowerShell. `.env.local` di folder itu menunjuk ke database **aktif**, jadi perintah `--commit` di bawah menulis ke produksi. Asisten AI tidak menjalankan langkah 4–7.

Perkiraan waktu: 1–2 jam, belum termasuk mengisi nilai awal stok dan alat.

## 0. Sebelum hari H (latihan, aman)

Latihan memakai salinan, tidak menyentuh produksi.

```powershell
npx tsx scripts/backup-turso.ts main
```

```powershell
npx tsx scripts/latihan-peralihan.ts backups\<berkas-utama>.sql e2e\.tmp\latihan.db
```

Harus berakhir `Selisih: 0`. Bila ada selisih, hentikan dan kirim keluarannya.

Latihan di Turso sementara (menguji batas waktu transaksi jarak jauh, belum pernah diuji): buat database Turso baru kosong, lalu

```powershell
$env:LATIHAN_AUTH_TOKEN = '<token database sementara>'
npx tsx scripts/latihan-peralihan.ts backups\<berkas-utama>.sql libsql://<database-sementara>.turso.io --remote-sementara
```

Skrip menolak URL yang sama dengan `TURSO_DATABASE_URL`. Bila gagal karena batas waktu, beri tahu; penyalinan perlu diganti ke `db.batch()`. Hapus database sementara dan `e2e\.tmp\latihan.db` setelah selesai (berisi data pribadi).

## 1. Pilih awal bulan

Pilih tanggal 1 sebuah bulan sebagai awal buku baru. Umumkan ke Admin dan Finance: **tidak ada input keuangan selama peralihan**. Inventory boleh jalan.

## 2. Cadangkan kedua database

```powershell
npx tsx scripts/backup-turso.ts
```

Harus muncul `[ok] utama` dan `[ok] inventory`. Simpan kedua berkas di `backups\` dan salin ke tempat lain. Tanpa dua `[ok]`, jangan lanjut.

## 3. Buang isi uji coba (hanya bila menu baru pernah dipakai di database aktif)

Lewati langkah ini bila `akt_transaksi` di aktif kosong. Periksa dulu:

```powershell
turso db shell <nama-database-aktif> "SELECT count(*) FROM akt_transaksi"
```

Bila tabelnya tidak ada atau hasilnya 0, lewati. Bila ada isi uji coba, buang (urutan: view, lalu tabel; trigger ikut terhapus):

```sql
DROP VIEW IF EXISTS akt_tagihan_saldo;
DROP VIEW IF EXISTS akt_transaksi_timpang;
DROP TABLE IF EXISTS akt_alokasi;
DROP TABLE IF EXISTS akt_tagihan;
DROP TABLE IF EXISTS akt_jurnal;
DROP TABLE IF EXISTS akt_transaksi;
DROP TABLE IF EXISTS akt_rekonsiliasi;
DROP TABLE IF EXISTS akt_periode_tutup;
DROP TABLE IF EXISTS akt_akun;
DELETE FROM schema_migrations WHERE nama = '004_akuntansi.sql';
```

Bila ada tabel `akt_*` lain di aktif, tampilkan dulu dengan `SELECT name FROM sqlite_master WHERE name LIKE 'akt_%'` dan tanya.

## 4. Migrasi

Dry-run dulu:

```powershell
npm run migrate
```

Diharapkan: `DRY-RUN. Belum diterapkan: 001_privasi.sql, 002_..., 003_..., 004_akuntansi.sql` (yang sudah pernah jalan tidak muncul). Lalu terapkan:

```powershell
npm run migrate -- --commit
```

Diharapkan: `Diterapkan: ...004_akuntansi.sql`.

## 5. Salin riwayat dan tagihan lama

```powershell
npx tsx scripts/salin-riwayat.ts
```

Diharapkan: `0 masalah`. Bila ada akun lama tak dikenal, skrip mencetak daftarnya; hentikan dan petakan akunnya bersama saya. Skrip juga mencetak **Daftar DP** dengan kolom `saran`:

- `terpakai`: DP sudah dipotong ke sewa.
- `tersedia`: DP masih jadi uang muka.
- `periksa`: **Anda yang memutuskan** (sebagian terpakai).

Susun daftar nomor DP yang sudah terpakai, lalu salin:

```powershell
npx tsx scripts/salin-riwayat.ts --commit --dp-terpakai=DP/1,DP/2
```

(`--dp-terpakai=` kosong berarti semua DP masih tersedia.) Diharapkan: `Selisih jurnal: 0` dan `Selisih tagihan: 0`. Aman dijalankan ulang; baris yang sudah ada dilewati.

Bila selisih tidak nol, **berhenti**, jangan nyalakan `BUKU_BARU`, kirim keluarannya.

## 6. Nyalakan buku baru

1. Isi tanggal mulai Inventory. Ini satu baris di `app_config`; tanpa baris ini nota pembelian tidak bisa disimpan. Pakai tanggal awal bulan yang Anda pilih:

   ```powershell
   turso db shell <nama-database-aktif> "INSERT OR REPLACE INTO app_config (key, value, updated_by) VALUES ('inventory_mulai', '2027-01-01', 'peralihan')"
   ```

2. Deploy kode ini (Vercel). Selama `BUKU_BARU` kosong, menu Keuangan baru tersembunyi dan API-nya menjawab 409, jadi kode boleh di-merge dan di-deploy lebih dulu tanpa efek. Migrasi 004 tetap harus sudah jalan sebelum `BUKU_BARU=1`.
   Teman Rara: merge `feat/baca-buku-baru` dan deploy **pada hari peralihan**, bukan lebih awal. Aturan pengingatnya berubah di kedua mode (berdasarkan sewa lunas yang berakhir, tanpa nominal), jadi pengingat yang sedang berjalan ikut berubah begitu kodenya naik.
3. Setel `BUKU_BARU=1` di **Vercel (Ops) dan Cloudflare (Teman Rara) bersamaan**, lalu deploy ulang keduanya. Ops menyala duluan tanpa Teman Rara tidak merusak data, tetapi status tagihan di Teman Rara baru ikut buku baru setelah variabelnya disetel.
4. Setelah variabel aktif, menu lama (pembayaran sewa, pendapatan non-sewa, aktivitas finansial, pengeluaran) hilang dan alamatnya diarahkan ke menu Keuangan.

## 7. Isi nilai awal dan cocokkan kas

Di menu Keuangan:

1. **Pembelian**: isi nilai awal tiap stok dan harga serta umur pakai tiap alat (bagian "belum bernilai"). Sampai terisi, Tutup bulan menolak.
2. **Tutup bulan → rekonsiliasi**: isi saldo nyata tiap kas dan bank dari rekening koran. Saldo buku harus sama; bila beda, catat selisihnya lewat Penyesuaian, jangan ubah jurnal lama.
3. Kunci semua bulan lama sekaligus, sampai bulan sebelum awal buku baru (bulan lama tidak punya rekening koran; buktinya adalah perbandingan dengan buku lama). Dry-run dulu:

   ```powershell
   npx tsx scripts/kunci-bulan-lama.ts --sampai=2026-12
   ```

   Diharapkan: `Tanpa selisih; bulan sampai 2026-12 akan dikunci.` Lalu:

   ```powershell
   npx tsx scripts/kunci-bulan-lama.ts --sampai=2026-12 --commit
   ```

   Skrip menolak jalan bila masih ada selisih dan menolak bulan berjalan. Bulan hanya bisa dibuka dari yang paling akhir, oleh Owner, dengan alasan.

## 8. Pemeriksaan sesudah nyala

- Laporan bulan terakhir di menu Keuangan → Laporan: laba bersih, total aset, total kewajiban sama dengan PDF yang sudah terkirim. Nama baris boleh berbeda (penyusutan jadi satu akun; DP sewa masuk Pendapatan Diterima di Muka).
- Buka Teman Rara untuk 3 penghuni acak: sisa tagihan dan status (lunas/sebagian/nunggak) sama dengan menu Tagihan.
- Pengingat: Web App tetap H-3. Teman Rara dan n8n tetap aturan lama (sewa berakhir 29 Januari → pengingat 22 Januari). Tunggu satu kiriman berikutnya dan cek isinya.
- Catat satu transaksi uji kecil, lihat muncul di Buku, lalu batalkan lewat jurnal pembalik.

## 9. Jalan mundur

Hanya selama **belum ada input baru** di buku baru:

1. Hapus `BUKU_BARU` di Vercel dan Cloudflare, deploy ulang. Menu lama aktif lagi dan buku lama tidak pernah diubah.
2. Buku baru dibiarkan (tidak mengganggu), atau dibuang seperti langkah 3 sebelum mencoba lagi.

Setelah ada input di buku baru, **jangan** mundur: koreksi ke depan lewat Penyesuaian, karena data baru tidak ada di buku lama.
