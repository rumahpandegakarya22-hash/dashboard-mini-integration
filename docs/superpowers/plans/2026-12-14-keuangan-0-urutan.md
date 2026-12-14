# Urutan rencana: menu Keuangan

Spec: [desain menu Keuangan](../specs/2026-12-14-keuangan-design.md). Enam rencana, masing-masing menghasilkan sesuatu yang bisa dicoba sendiri. Rencana 2-5 ditulis rinci setelah rencana sebelumnya selesai, supaya nama fungsi dan tabelnya mengikuti kode yang sudah ada.

| # | Rencana | Hasil | Bergantung |
|---|---|---|---|
| 1 | [Fondasi](2026-12-14-keuangan-1-fondasi.md) | Tabel baru, mesin jurnal, uang keluar/masuk umum, pindah kas, saldo awal, kelola akun, Buku | — |
| 1b | [Salin riwayat dan laporan](2026-12-14-keuangan-1b-riwayat-laporan.md) | Riwayat jurnal disalin dengan selisih nol; laporan keuangan dan bulanan bisa membaca tabel baru, belum dinyalakan | 1 |
| 2 | Tagihan dan sewa | Tagihan, cicilan, DP, denda, selisih kamar, deposit, verifikasi bukti, invoice untuk Teman Rara | 1 |
| 3 | Inventory | Pembelian (Finance melengkapi), jurnal pemakaian FIFO, akun per barang dan alat, penyusutan per alat | 1 |
| 4 | Tutup bulan dan laporan | Rekonsiliasi, penyesuaian, amortisasi dibayar di muka, kunci periode, lima laporan dari `akt_jurnal`, laporan bulanan otomatis (keuangan, owner, KPI) pindah sumber | 1-3 |
| 5 | Peralihan | Salin seluruh riwayat (termasuk tagihan dan pelunasan lama), nyalakan `BUKU_BARU`, dashboard dan Teman Rara membaca tabel baru, menu lama dimatikan ([daftar berkas](2026-12-14-keuangan-cakupan.md)) | 1-4 |

Diputuskan pemilik 2026-12-14: seluruh riwayat disalin ke format baru dengan nol selisih, jadi laporan semua bulan dibaca dari tabel baru. Saldo awal (rencana 1) tidak dipakai sesudah riwayat disalin. Uji coba menu baru di database aktif harus dibuang sebelum penyalinan, dengan membuat ulang tabel `akt_*`, karena jurnal tidak bisa dihapus.

**Menu lama tetap dipakai sampai rencana 5.** Laporan dan dashboard yang sekarang membaca `jurnal_transaksi`, jadi input di menu baru belum muncul di sana. Sebelum rencana 5, menu baru hanya untuk uji coba dan isinya dikosongkan saat peralihan.
