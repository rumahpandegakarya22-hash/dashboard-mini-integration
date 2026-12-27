# UI Aturan Poin dan Pelanggaran Peraturan

Acuan tampilan: `docs/superpowers/mockups/2026-12-27-aturan-poin.html` dan `2026-12-27-pelanggaran.html` (disetujui pemilik, 27 Des 2026).

## Tujuan
Kedua halaman lebih enak dipakai, terutama di HP. Aturan bisnis, database, dan hak akses tidak berubah.

## Pendekatan
1. Tulis ulang dua panel dengan komponen kecil bersama (tab, grup buka/tutup) di atas API yang ada. **Dipilih**.
2. Menambal form lama dengan CSS saja. Ditolak: alur (antrean, langkah, panel edit) tidak bisa dicapai.

## Aturan Poin
- Tab: Pelanggaran, Tangga sanksi, Angka umum.
- Daftar berkelompok (buka/tutup), cari, filter, sakelar aktif di baris.
- Satu panel edit: di samping (desktop) atau dari bawah (HP). Bertanya sebelum membuang perubahan.
- Admin hanya membaca.

## Pelanggaran Peraturan
- Tab: Ditindak, Catat baru, Riwayat.
- Catat: tiga langkah, ringkasan dampak (dihitung server lewat `pratinjau`), layar "Tercatat" berisi pesan WA.
- Antrean per tahap, termasuk sanksi/denda yang belum dilaksanakan.

## Perubahan API
- `POST catat` ikut mengembalikan `id` catatan baru.
- `daftar` ikut mengembalikan `jamKeberatan` dan `ambangTertinggi`.

## Di luar lingkup
Perhitungan poin, migrasi, modul lain.
