# Menu Keuangan: satu tempat untuk pendapatan dan pengeluaran

2026-12-14. Status: menunggu persetujuan pemilik.

## Tujuan

Prinsip dan alur pencatatan mengikuti acuan pemilik (catatan akuntansi poin 1-4 dan diagram siklus 11 langkah), lewat **satu menu**, dengan laporan keuangan yang terbentuk otomatis.

## Prinsip

- **Kesatuan usaha:** uang yang diambil pemilik dicatat prive, belanja pribadi bukan beban.
- **Akrual:** pendapatan dan beban dicatat saat hak atau kewajiban timbul. Sewa di muka = liabilitas, diakui di bulan sewanya.
- **Matching:** beban di periode yang sama dengan pendapatannya.
- **Berpasangan:** total debit = total kredit.
- **Deposit jaminan** = liabilitas. Aset tetap disusutkan.

## Alur (nomor sesuai diagram)

```mermaid
flowchart TD
    A["1. Input transaksi"] --> B{"2. Ada lampiran bukti?"}
    B -- "Tidak" --> X["Lengkapi bukti"] --> B
    B -- "Ya" --> C["3-5. Sistem menentukan akun,<br/>debit dan kredit dari jenis transaksi"]
    C --> J["Jurnal umum"] --> BB["6. Buku besar"] --> NS["7. Neraca saldo"]
    NS --> R["8. Rekonsiliasi"]
    R --> OK{"Saldo benar?"}
    OK -- "Tidak" --> K["Koreksi lewat jurnal"] --> BB
    OK -- "Ya" --> P["9. Jurnal penyesuaian"] --> NS2["10. Neraca saldo disesuaikan"]
    NS2 --> L["11. Laporan keuangan, periode dikunci"]
```

**Validasi = lampiran wajib** (diputuskan pemilik). Tanpa persetujuan orang kedua. Jurnal yang dibuat sistem (penyusutan, amortisasi, pengakuan sewa, potong DP) tidak butuh lampiran.

## Menu

| Tab | Isi | Owner | Admin | Finance |
|---|---|---|---|---|
| Transaksi | Daftar semua transaksi; tombol Uang masuk, Uang keluar, Pindah kas | semua | uang masuk penghuni | semua |
| Tagihan | Sewa, denda, selisih kamar: terbit, sisa, void | semua | semua | semua |
| Buku | Jurnal umum, buku besar, neraca saldo | ya | tidak | ya |
| Tutup bulan | Rekonsiliasi, penyesuaian, kunci periode | ya | tidak | ya (buka kunci: Owner saja) |
| Laporan | 5 laporan | ya | tidak | ya |

Menggantikan: Pembayaran & Verifikasi, Aktivitas Finansial, halaman Laporan Keuangan, transaksi di panel Deposit, tombol bayar denda, dan pencatatan pembelian aset. Daftar aset dan penyusutannya tetap di halaman Aset Tetap.

## Jenis transaksi dan jurnalnya

Pengguna memilih jenis; akun tidak dipilih manual kecuali akun kas/bank dan kategori beban.

| Uang masuk | Debit / Kredit |
|---|---|
| Sewa (penuh atau cicilan) | Kas / 1003 (tagihan lebih dulu, lihat desain sewa) |
| DP | Kas / 2004 |
| Deposit jaminan | Kas / 2005 |
| Denda, selisih ganti kamar, listrik atau barang tambahan | Kas / 1003 (tagihan lebih dulu) |
| Pendapatan lain (bukan penghuni) | Kas / akun pendapatan |
| Modal atau investor | Kas / 3001 atau 3002 |
| Pinjaman | Kas / 2501 |

| Uang keluar atau kewajiban | Debit / Kredit |
|---|---|
| Beban dibayar langsung | Beban / Kas |
| Beban belum dibayar | Beban / 2001 |
| Bayar utang | Utang / Kas |
| Beban dibayar di muka | 1005 / Kas, amortisasi otomatis |
| Beli aset tetap | Aset / Kas, sekaligus masuk daftar aset |
| Kembalikan deposit | 2005 / Kas |
| Prive | 3003 / Kas |
| Cicilan pinjaman | 2501 dan beban bunga / Kas |
| Setor pajak | 2006 / Kas |

Tagihan terbit: denda Dr 1003 / Cr 4005; selisih kamar dan tambahan Dr 1003 / Cr 4001, atau Cr 2004 lalu diakui per bulan bila periodenya diisi. Potongan deposit saat check-out untuk tagihan yang belum dibayar mengkredit 1003.

## Data

Dibuat ulang dari nol (diputuskan pemilik 2026-12-14). Rancangan: [akuntansi-baru.sql](../../../db/rancangan/akuntansi-baru.sql), belum diterapkan ke database.

| Tabel | Isi |
|---|---|
| `akt_akun` | COA baru, kode mengikuti catatan pemilik (1001 dst.) |
| `akt_transaksi`, `akt_jurnal` | jurnal umum berkepala, baris debit dan kredit; tidak bisa diubah atau dihapus |
| `akt_tagihan`, `akt_alokasi` | tagihan dan pelunasannya (penuh, cicilan, potong DP) |
| `akt_rekonsiliasi`, `akt_periode_tutup` | tutup bulan |

Buku besar, neraca saldo, dan laporan dihitung dari `akt_jurnal`. Tabel lama tidak dihapus. Data lama dicadangkan di `backups/` (lokal, tidak masuk Git). Diputuskan pemilik 2026-12-14: **seluruh riwayat disalin** ke format baru dengan nol selisih, dan laporan (termasuk laporan bulanan otomatis) membaca tabel baru. Diminta pemilik 2026-12-14: semua program, termasuk Teman Rara, membaca sistem baru ([cakupan](../plans/2026-12-14-keuangan-cakupan.md)). `invoice_sewa` tetap dibuat untuk rincian tagihan dan bukti transfer; status dan sisa dibaca dari `akt_tagihan_saldo`.

## Form: salah input dibuat sulit

Diminta pemilik 2026-12-14. Pengguna menjawab apa yang terjadi; akun, debit, dan kredit ditentukan sistem.

**Alur uang keluar:** pilih kejadian (Bayar tagihan/beban, Kembalikan deposit, Prive, Bayar utang) lalu isi field kejadian itu saja.

| Field | Cara isi | Yang dicegah |
|---|---|---|
| Sumber dana | pilihan: hanya akun aset bertanda kas/bank; atau "Belum dibayar" (utang) / "Uang pribadi pemilik" (tambahan modal) | piutang, stok, atau beban jadi sumber dana |
| Barang atau alat | cari dan pilih dari daftar inventory, tidak bisa teks bebas; satuan terisi otomatis | barang tidak jelas, akun salah |
| Barang baru | dibuat dari form yang sama, dengan peringatan nama mirip | barang ganda |
| Jumlah | angka > 0 dengan satuan | nol, negatif, satuan tertukar |
| Harga | total per baris; harga satuan dihitung dan ditampilkan | salah antara harga satuan dan total |
| Total nota | diisi terpisah, harus sama dengan jumlah baris | baris terlewat atau salah ketik |
| Tanggal | pemilih tanggal; masa depan dan periode terkunci tidak bisa dipilih | salah periode |
| Lampiran | wajib, ada pratinjau | tanpa bukti |

Satu nota boleh banyak baris barang dengan satu lampiran. Barang masuk akun anak 1004, alat akun anak 1503 (dengan umur manfaat wajib).

**Uang masuk penghuni:** pilih penghuni, muncul tagihan terbukanya, nominal terisi sebesar sisa dan tidak bisa melebihinya.

**Sebelum simpan:** ringkasan bahasa biasa, misalnya "Stok Cairan Pel bertambah 5 botol senilai Rp100.000. Bank Operasional berkurang Rp100.000."

**Penjaga:** tombol simpan terkunci selama proses (tidak dobel); konfirmasi bila tanggal, nominal, dan barang sama dengan transaksi lain; kas tidak boleh minus; salah simpan diperbaiki dengan "Batalkan dan isi ulang" (jurnal pembalik otomatis).

**Yang tetap bisa salah:** angka yang salah dibaca dari nota dan diketik sama di dua tempat, barang atau tanggal yang keliru dipilih, dan lampiran yang tidak sesuai. Ini tertangkap di rekonsiliasi dan hitung stok.

## Pembelian stok dan alat: input di Inventory

Diputuskan pemilik 2026-12-14: pembelian diinput di Inventory, lalu terlihat dan bisa diedit dari menu Keuangan. Menu Keuangan tidak punya tombol beli stok sendiri, supaya tidak tercatat dua kali.

- Form beli di Inventory memakai aturan field di atas, tetapi **tanpa sumber dana**: barang, jumlah, harga, total nota, dan lampiran wajib.
- Sumber dana diisi Finance (diputuskan pemilik). Saat input, jurnalnya Dr persediaan atau peralatan / Cr 2009 Pembelian Belum Dilengkapi, dan stok langsung bertambah. Saat Finance melengkapi: Dr 2009 / Cr kas atau bank (atau Utang Usaha bila belum dibayar, Tambahan Modal bila uang pribadi). Akun 2009 adalah usulanku.
- Transaksi berstatus "belum lengkap" tampil di daftar tugas Finance, dan periode tidak bisa dikunci selama saldo 2009 belum nol.
- Satu simpan menghasilkan batch stok (atau daftar alat) dan jurnalnya.
- Di Keuangan, pembelian tampil di tab Transaksi dengan nama barang, jumlah, harga, sumber dana, dan nota.
- Edit dari Keuangan mengubah data inventory juga. Jurnal lama dibalik dan jurnal baru dibuat, jadi riwayatnya tetap ada.
- Kalau sebagian stok sudah dipakai: jumlah tidak bisa di bawah yang terpakai, dan selisih harga dibagi ke beban (yang terpakai) dan persediaan (sisanya).
- Periode terkunci: koreksi bertanggal hari ini.

## Kelola daftar akun

Diminta pemilik 2026-12-14: akun bisa ditambah, diedit, dan dikurangi dari web app (tab Buku; Owner dan Finance).

| Akun | Edit nama | Ubah kode/jenis | Nonaktifkan | Hapus |
|---|---|---|---|---|
| Belum pernah dipakai | ya | ya | ya | ya |
| Sudah ada jurnal | ya | tidak | ya | tidak |
| Akun sistem (dipakai jurnal otomatis) | ya | tidak | tidak | tidak |

Akun nonaktif hilang dari pilihan, tetapi tetap muncul di laporan lama. Aturan ini dijaga database. Akun baru masuk laporan menurut kelompok dan jenis arus kasnya.

## Persediaan dan alat

Diputuskan pemilik 2026-12-14: nilai uang dihitung per barang, jurnal otomatis tiap pemakaian, dan **semua alat disusutkan sejak tanggal dibeli, tanpa batas harga**.

| | Bahan habis pakai | Alat |
|---|---|---|
| Akun | anak dari 1004, satu per barang | anak dari 1503, satu per alat |
| Saat dibeli | Dr persediaan / Cr kas | Dr peralatan / Cr kas, masuk daftar aset |
| Jadi beban | tiap dipakai: Dr 5013 / Cr persediaan, senilai FIFO | tiap bulan: Dr 5007 / Cr 1592 |

- Akun anak dibuat otomatis saat barang atau alat ditambahkan. Laporan menjumlahkannya ke akun induk.
- FIFO dan harga per batch sudah ada di inventory (`purchase_batches`). Jurnalnya yang belum.
- Data alat (`alat_inventaris`) perlu harga beli, tanggal beli, dan umur manfaat.
- Umur manfaat diisi per alat, tanpa nilai bawaan (diputuskan pemilik). Penyusutan garis lurus: harga beli / umur dalam bulan, nilai sisa 0. Alat yang datanya belum lengkap ditandai "belum disusutkan" dan menahan penguncian periode.
- Stok lama tanpa batch harga perlu harga awal; alat lama perlu harga dan tanggal beli, lalu penyusutannya dihitung dari tanggal itu.
- Harga dimasukkan lewat web app, bukan impor berkas (diputuskan pemilik). Bahan berstok tanpa batch butuh isian "harga awal" yang memberi nilai stok yang ada tanpa menambah jumlahnya. Alat butuh isian harga beli, tanggal beli, dan umur manfaat.
- Database inventory terpisah, jadi tidak satu transaksi dengan jurnal. Id transaksi jurnal diturunkan dari id pemakaian (`INV-<id>`) supaya pengiriman ulang tidak dobel.

## Tutup bulan

1. Rekonsiliasi: isi saldo nyata tiap akun kas dan bank; selisih harus dijelaskan dengan transaksi sebelum lanjut. Daftar piutang dan utang ditampilkan untuk diperiksa.
2. Penyesuaian: jurnal manual debit dan kredit bebas, alasan wajib.
3. Kunci: tidak ada jurnal baru bertanggal di periode itu. Koreksi dan void sesudahnya bertanggal hari ini.

## Laporan

Laba rugi, neraca, dan arus kas memakai mesin yang ada. Baru: **perubahan ekuitas** (awal + tambahan modal + laba - prive) dan **CALK** (teks kebijakan yang bisa diedit, ditambah rincian otomatis aset tetap, utang, dan deposit).

## Pendekatan

| | Isi | Timbal balik |
|---|---|---|
| A | Tabel lama tetap, ditambah tabel kecil | Cepat; data tersebar. Sempat dipilih, lalu diganti |
| B (dipilih) | Tabel transaksi dan COA baru dari nol | Paling rapi; semua pembaca data lama harus dipindah |
| C | Software akuntansi luar | Biaya langganan dan integrasi |

## Tahap

1. **Menu Transaksi dan Tagihan**, termasuk [desain pembayaran sewa](2026-12-14-pembayaran-sewa-design.md), pengeluaran, dan lampiran wajib.
2. **Buku:** jurnal umum, buku besar, neraca saldo.
3. **Tutup bulan.**
4. **Perubahan ekuitas dan CALK.**

Menu lama dimatikan hanya setelah penggantinya jalan.

## Bukan cakupan

konsolidasi properti kedua, perhitungan pajak, DP dari booking batal.

## Keputusan yang kuambil sendiri, tolong cek

1. Hak akses per tab di atas meneruskan pembagian sekarang: Admin mengurus uang penghuni, Finance sisanya.
2. "Pindah kas" ditambahkan sebagai tombol ketiga, karena bukan pendapatan atau pengeluaran.
3. 1003 Piutang Sewa dipakai untuk semua piutang penghuni, tidak hanya sewa.
4. Bukti dari Teman Rara sudah terhitung lampiran; admin tinggal mengisi nominal dan akun kas.

## Selesai kalau

Tiap jenis transaksi menghasilkan jurnal sesuai tabel; input tanpa lampiran ditolak; neraca saldo seimbang; neraca memenuhi aset = liabilitas + ekuitas; periode terkunci menolak jurnal baru.
