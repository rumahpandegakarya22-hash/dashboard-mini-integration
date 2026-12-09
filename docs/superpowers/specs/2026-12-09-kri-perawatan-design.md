# Desain: Key Risk Indicator (KRI) Perawatan

Tanggal: 9 Desember 2026. Status: disetujui di chat 9 Desember 2026.

## Tujuan
Owner dan Operasional melihat perawatan atau inspeksi rutin yang sudah lewat jadwalnya (servis AC, inspeksi kelistrikan, dan sejenisnya) sebelum jadi kerusakan. Peringatan muncul sebelum jatuh tempo, tetap tampil selama belum dikerjakan, dan ikut terkirim ke Telegram.

Bukan tujuan: KRI di luar perawatan (keuangan, penghuni), penjadwalan otomatis tiket, WhatsApp atau email, KRI per unit/kamar, peringatan di PDF laporan bulanan.
Gagal bila: peringatan tampil "aman" padahal datanya tidak ada, atau staf harus mengisi data dua kali.

## Keputusan (atas persetujuan di chat 9 Desember 2026)
- Daftar aturan KRI terpisah, dikelola Owner.
- Basis "kapan terakhir" = tiket Perawatan Preventif yang sudah ada. Staf tidak memilih KRI dan tidak mengisi form baru.
- Peringatan muncul di Owner dan Operasional, dengan peringatan akan datang.
- Telegram: ditambahkan ke cron yang sudah ada, satu proses, pesan terpisah dari pengingat tagihan.

## Pendekatan yang dipertimbangkan
- **A (dipilih, versi ringan):** aturan KRI + tiket yang ada. Status dihitung saat dibaca.
- B, log KRI terpisah: ditolak, staf mengisi dua kali.
- C, KRI per objek (AC tiap kamar): ditolak untuk sekarang. Keterbatasannya ada di bawah.

## Cara kerja

### Aturan KRI (tabel baru `kri_aturan`)
Kolom: `id`, `nama`, `fasilitas` (wajib), `jenis_perawatan` (boleh kosong = jenis apa pun), `interval_hari`, `akan_datang_hari` (bawaan 14), `tanggal_awal` (wajib), `aktif`, `dibuat_pada`.
Contoh: "Servis AC" = fasilitas "AC", jenis "Pembersihan Berkala", 90 hari. "Inspeksi kelistrikan" = fasilitas "Kelistrikan", jenis "Pengecekan Rutin", 180 hari.
Nonaktif, tidak dihapus, supaya riwayat utuh. Dikelola Owner di halaman admin, mengikuti pola halaman Aturan Poin.

### Pencocokan tiket
Tiket `maintenance_pm` cocok dengan aturan bila `sumber_laporan` (kolom fasilitas, lihat catatan kolom tertukar di `handlers/maintenance.ts`) sama persis dengan `fasilitas`, dan `lokasi_item` (jenis perawatan) sama bila aturan menyebut jenis. Tiket dihitung hanya bila status "Selesai".
Terakhir dilakukan = tanggal terbaru dari `tanggal_selesai` tiket yang cocok, dan `tanggal_awal` aturan; ambil yang terbaru.
`tanggal_awal` wajib diisi Owner saat membuat aturan, karena riwayat lama bertulis teks bebas dan tidak terbaca.

### Perubahan form Perawatan Preventif
Isian **Fasilitas/Item** berubah dari teks bebas menjadi pilihan. Isi pilihan = daftar fasilitas KRI aktif (tabel `kri_fasilitas`, dikelola Owner, bisa ditambah dan dinonaktifkan). Tidak ada "Lainnya" dan tidak ada ketik manual; server menolak nama di luar daftar. Aturan KRI juga memilih fasilitas dari daftar ini. Fasilitas yang dipakai aturan aktif tidak bisa dinonaktifkan. Form ubah tiket lama yang fasilitasnya tidak ada di daftar terbuka dengan pilihan kosong, dan wajib dipilih ulang saat disimpan.
Status "Selesai" mewajibkan **Tanggal Selesai** terisi, di form input dan form ubah (validasi di server, bukan hanya di layar). Tiket lama berstatus Selesai tanpa tanggal tidak dihitung KRI.

### Status (dihitung saat dibaca, tidak disimpan)
`jatuh_tempo = terakhir + interval_hari`. Dibandingkan dengan hari ini (WIB):
- **Aman:** lebih dari `akan_datang_hari` sebelum jatuh tempo.
- **Akan datang (kuning):** jatuh tempo dalam `akan_datang_hari` hari ke depan.
- **Lewat (merah):** jatuh tempo sudah lewat, tampil sampai ada tiket Selesai yang cocok.
Status tidak pernah basi karena tidak ada kolom status yang harus diperbarui.

### Tampilan
**Beranda Mini App:** satu kartu ringkas per indikator, berisi jumlah dan tautan ke rincian.
- Tagihan (Owner, Admin, Sales): contoh "3 terlambat, 2 jatuh tempo, 1 pengingat".
- Risiko Perawatan (Owner, Operasional): contoh "1 lewat, 2 akan datang".
Kartu menampilkan pesan gagal, bukan angka nol, bila data tidak terbaca.

**Rincian tagihan:** daftar lengkap Pengingat Tagihan yang sekarang di beranda (tiga bagian, tombol WhatsApp, isi tidak berubah) pindah ke bagian atas halaman Status Kamar (`/ops/admin/status-kamar`). Sales diberi akses ke halaman itu hanya untuk bagian tagihan; bagian ubah status kamar tetap untuk Owner, Admin, Operasional. Pemeriksaan role dilakukan di server sebelum data dibaca.

**Rincian KRI:** halaman sendiri "Risiko Perawatan" di menu "Kamar", karena KRI tidak terkait kamar. Isi: nama KRI, terakhir dilakukan, jatuh tempo, selisih hari; urutan lewat, akan datang, aman. Kartu juga tampil di Overview dashboard Owner.

**Panel Management by Exception** tetap di dashboard Owner, tidak berubah.

### Telegram
Cron yang ada (`/api/cron/pengingat-tagihan`, harian 01:00 UTC) menjalankan dua proses berurutan dalam satu panggilan: pengingat tagihan lalu pengingat KRI. Pesan KRI terpisah dari pesan tagihan, ke chat yang sama (`TELEGRAM_CHAT_ID`).
Pola sama dengan tagihan: klaim baris di tabel log baru `kri_pengingat_log` (unik per aturan, jatuh tempo, tahap, putaran), baru kirim; klaim dilepas bila kirim gagal supaya dicoba lagi.
Tahap: `akan_datang` sekali per jatuh tempo; `lewat` sekali saat lewat, lalu diulang tiap 7 hari selama belum dikerjakan (putaran = hari lewat dibagi 7).
Kegagalan satu proses tidak menghentikan yang lain. Bila ada yang gagal, cron mengembalikan 500 supaya tercatat gagal.

## Akses
Kelola aturan: Owner. Lihat kartu: Owner dan Operasional. Role lain tidak menerima data.

## Keterbatasan yang diterima
- KRI berlaku per kelompok, bukan per unit. Servis satu AC menutup KRI "AC". Cara menyiasati: buat beberapa aturan (mis. "AC Lantai 1", "AC Lantai 2"). KRI per unit dikerjakan nanti bila perlu.
- Tiket lama yang bertulis teks bebas tidak terbaca; `tanggal_awal` menggantikannya.

## Pilihan yang sudah disetujui
- `akan_datang_hari` per aturan, bawaan 14 hari.
- Telegram mengulang pesan "lewat" tiap 7 hari selama belum dikerjakan.
- Status "Selesai" wajib punya tanggal selesai.
- Satu chat Telegram (`TELEGRAM_CHAT_ID`) untuk tagihan dan KRI.

## Untuk pembangun
Murni dulu: modul penghitung status di `src/lib/kri/` dengan tes (aman, akan datang, lewat, batas tepat di hari jatuh tempo, tiket batal/belum selesai, `tanggal_awal` lebih baru dari tiket, zona WIB). Lalu skema `db/schema/042_kri.sql`, query, halaman aturan, validasi Selesai wajib tanggal, form, kartu beranda, halaman rincian, pemindahan tagihan ke Status Kamar, dan cron. Ikuti pola `src/lib/pengingat/` dan `src/lib/pengecualian/`.
