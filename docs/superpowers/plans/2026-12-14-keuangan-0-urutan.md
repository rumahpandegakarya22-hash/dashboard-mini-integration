# Urutan rencana: menu Keuangan

Spec: [desain menu Keuangan](../specs/2026-12-14-keuangan-design.md). Enam rencana, masing-masing menghasilkan sesuatu yang bisa dicoba sendiri. Rencana 1 dan 1b sudah dikerjakan; 2-5 ditulis terhadap kode per 2026-12-14. Nama fungsi di rencana 3-5 dicocokkan lagi dengan kode sebelum dikerjakan.

| # | Rencana | Hasil | Bergantung |
|---|---|---|---|
| 1 | [Fondasi](2026-12-14-keuangan-1-fondasi.md) | Tabel baru, mesin jurnal, uang keluar/masuk umum, pindah kas, saldo awal, kelola akun, Buku | — |
| 1b | [Salin riwayat dan laporan](2026-12-14-keuangan-1b-riwayat-laporan.md) | Riwayat jurnal disalin dengan selisih nol; laporan keuangan dan bulanan bisa membaca tabel baru, belum dinyalakan | 1 |
| 2 | [Tagihan dan sewa](2026-12-14-keuangan-2-tagihan-sewa.md) | Tagihan, cicilan, DP, denda, selisih kamar, deposit, verifikasi bukti, invoice untuk Teman Rara | 1 |
| 3 | [Inventory dan aset](2026-12-14-keuangan-3-inventory-aset.md) | Pembelian (Finance melengkapi), jurnal pemakaian FIFO, akun per barang dan alat, penyusutan per alat | 1 |
| 4 | [Tutup bulan dan laporan](2026-12-14-keuangan-4-tutup-bulan-laporan.md) | Rekonsiliasi, penyesuaian, amortisasi dibayar di muka, kunci periode, lima laporan dari `akt_jurnal`, laporan bulanan otomatis (keuangan, owner, KPI) pindah sumber | 1-3 |
| 5 | [Peralihan](2026-12-14-keuangan-5-peralihan.md) | Salin seluruh riwayat (termasuk tagihan dan pelunasan lama), nyalakan `BUKU_BARU`, dashboard dan Teman Rara membaca tabel baru, menu lama dimatikan ([daftar berkas](2026-12-14-keuangan-cakupan.md)) | 1-4 |

Diputuskan pemilik 2026-12-14: seluruh riwayat disalin ke format baru dengan nol selisih, jadi laporan semua bulan dibaca dari tabel baru. Saldo awal (rencana 1) tidak dipakai sesudah riwayat disalin. Uji coba menu baru di database aktif harus dibuang sebelum penyalinan, dengan membuat ulang tabel `akt_*`, karena jurnal tidak bisa dihapus.

**Menu lama tetap dipakai sampai rencana 5.** Laporan dan dashboard yang sekarang membaca `jurnal_transaksi`, jadi input di menu baru belum muncul di sana. Sebelum rencana 5, menu baru hanya untuk uji coba dan isinya dikosongkan saat peralihan.
