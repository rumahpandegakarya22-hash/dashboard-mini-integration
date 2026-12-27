# Perjanjian Kontrak Sewa (PDF)

## Tujuan
Admin membuat perjanjian sewa siap cetak tanpa mengetik ulang data yang sudah ada di sistem.

## Batasan
- NIK, alamat KTP, dan data wali hanya diketik saat membuat PDF. Tidak disimpan ke database, `audit_log`, maupun log server.
- PDF tidak disimpan di server atau Drive, hanya diunduh. Scan yang sudah ditandatangani bisa diunggah lewat jalur `Surat Kontrak` yang sudah ada.
- Tidak ada tanda tangan digital.
- Tempat dan tanggal lahir disimpan di data booking (keputusan pemilik). Migrasi `010`: kolom `booking.tempat_lahir` dan `booking.tanggal_lahir`; `tanggal_lahir` disalin ke `active_tenant` saat check-in. `docs/DATA-PRIBADI.md` diperbarui.

## Pendekatan
1. **Template HTML di kode + `htmlKePdf` (dipilih).** Memakai ulang generator PDF invoice. Perubahan isi perjanjian harus lewat kode.
2. Template Google Docs diisi lewat API. Teks mudah diedit, tetapi data sensitif tersalin ke Drive dan menambah ketergantungan.
3. Mail merge `.docx`. Menambah library, hasilnya masih perlu dikonversi ke PDF.

## Alur
0. Form booking kamar (modul Penghuni Baru) mendapat field `Tempat Lahir` dan `Tanggal Lahir`, juga bisa diubah lewat edit booking.
1. Menu baru **Perjanjian Kontrak Sewa** (peran owner/admin) berisi daftar booking, tombol **Buat Perjanjian** per baris.
2. Form terisi otomatis dari data yang ada; semua isian bisa diubah.
3. `POST /api/ops/admin/perjanjian` menerima isian, mengembalikan PDF.

| Isian | Sumber awal |
|---|---|
| Nama, no. HP | `tr_pendaftaran`, cadangan `booking` |
| Pekerjaan | `tr_pendaftaran.pekerjaan` |
| Instansi/Kampus | `tr_pendaftaran.institusi` |
| Kamar, lantai, tipe | `kamar` |
| Tanggal mulai, durasi | `booking.tgl_masuk`, `durasi_bulan` |
| Harga per bulan | `booking.harga_disepakati` |
| DP | `invoice_dp.grand_total` |
| Listrik | dari tipe kamar: termasuk sewa hanya `Eco (Non AC)`, selain itu ditanggung Penghuni |
| Tempat/tanggal lahir | `booking`; bisa diisi/dikoreksi di form, disimpan ke `booking`, `occupancy_history`, `active_tenant` |
| NIK, alamat KTP, NIK Pengelola | diketik |
| Nomor surat | otomatis, lihat di bawah |

## Nomor surat
`ADM/PSK/TD/NNN/YYYY`, NNN = 001–999, YYYY = tahun tanggal tanda tangan. Urutan mulai lagi dari 001 tiap tahun. Nomor diberikan saat PDF dibuat dan disimpan di `app_config` (kunci per booking), sehingga cetak ulang memakai nomor yang sama. Hanya nomor yang disimpan, tanpa data penghuni.

## Wali
Jika umur pada tanggal mulai sewa di bawah 18 tahun (dihitung dari tanggal lahir di form; bila kosong, PDF tidak bisa dibuat):
form menampilkan isian wali (nama, NIK, no. HP, alamat selebar form), dan PDF memakai Pihak Ketiga, Pasal 8 tanggung jawab wali, kalimat persetujuan data di Pasal 7, serta kolom tanda tangan wali. Nama dan no. HP wali terisi awal dari kontak darurat 1. Baris `Hubungan dengan Penghuni` tetap ada di PDF, dikosongkan untuk diisi tangan (tidak ada isiannya di form).

Satu template untuk dua versi.

## Teks
Disalin persis dari dua dokumen `.docx` pemilik (Desember 2026), kecuali baris `Kampus/pekerjaan` yang dipecah menjadi `Pekerjaan` dan `Instansi/Kampus`. Nomor peraturan `ADM/PRT/VI/2026/009` ditulis tetap di template.

## Di luar versi pertama
Tanda tangan digital.

Penghuni yang sudah check-in ikut masuk daftar sejak 27 Des 2026.

## Uji
Test untuk penyusun HTML: umur 17 tahun 364 hari memuat bagian wali, tepat 18 tahun tidak; isian kosong ditolak.
