# Desain: Sistem Poin Pelanggaran

Status: **disetujui 28 November 2026**. Belum ada kode atau perubahan database.
Sumber aturan: Google Doc `Contoh_Sistem_Sanksi_Kost_Tiga_Dara` (draf, diubah 6 Nov 2026) dan `Improvement Peraturan Kost`.

## Tujuan
Standar terukur, bukti wajib, dan sanksi bertingkat yang diterapkan sama ke semua penghuni.
Semua angka aturan bisa diatur dari menu. Penghuni melihat poinnya di Teman Rara.

Bukan tujuan: pemutusan sewa otomatis, penagihan denda otomatis lewat payment gateway, CCTV atau unggah rekaman otomatis.

## Keputusan (28 Nov)
- Sanksi: peringatan dan denda uang.
- Bila tabel tangga (bagian 3) berbeda dengan simulasi (bagian 8), **tabel yang benar**.
- Poin turun dengan dua aturan: berkurang bertahap saat bersih, dan hangus karena umur.
- Mencapai tingkat berdenda lagi karena pelanggaran baru = denda baru. Satu catatan tidak pernah menagih dua kali.
- Denda dibayar masuk akun 4102 Denda; laporan bulanan merinci denda dan pemakaiannya untuk kebersihan.
- Penghuni melihat poin di Teman Rara.

## Pendekatan
- **A (dipilih):** poin aktif dihitung ulang dari catatan setiap dibaca oleh satu fungsi murni. Sanksi yang sudah jatuh disimpan sebagai baris tersendiri.
- B (ditolak): saldo disimpan dan dikurangi cron. Saldo salah bila cron gagal, dan sulit diaudit.
- C (ditolak): angka ditulis tetap di kode. Tidak bisa diatur.

## Parameter yang bisa diatur (owner)
Halaman Ops baru **Aturan Poin** (Pengaturan). Nilai awal diisi dari draf.

**Daftar pelanggaran** (satu baris per kode): kode, nama, kelompok (ringan/sedang/berat), poin, bukti yang sah, denda per satuan dan nama satuannya, sanksi langsung (tingkat surat atau tidak ada), jumlah kejadian yang memicu usulan pengakhiran sewa (kosong = tidak ada), aktif.
Isi awal: R1–R6 (1 poin), S1–S5 (2 poin), dan 10 pelanggaran berat di bagian 4.

**Tangga sanksi** (satu baris per ambang): ambang poin, nama sanksi, nominal denda, tindakan wajib, teks pesan WA.

| Poin | Sanksi | Denda |
|---|---|---|
| 1 | Pengingat via chat | 0 |
| 2 | Pengingat tahap II via chat | 0 |
| 3 | SP I + bertanggung jawab atas kesalahan | 0 |
| 4 | SP II | Rp100.000 |
| 5 | SP III (final) + klarifikasi + komitmen tambahan | 0 |
| 6 | Usulan pengakhiran sewa | 0 |

**Angka umum:** masa hangus 90 hari · hari bersih per pengurangan 30 · poin dikurangi 1 · jendela eskalasi 7 hari · tambahan eskalasi 1 · batas pemberitahuan 24 jam · batas keberatan 48 jam · batas keputusan 48 jam · batas bayar denda 7 hari · tanggal mulai berlaku (sosialisasi 14 hari).

## Aturan hitung
1. Hanya catatan berstatus **berlaku**, tidak di-void, dan bertanggal sejak tanggal mulai berlaku yang berpoin.
2. Eskalasi: kode yang sama dengan catatan sebelumnya dalam 7 hari mendapat +1. Dihitung ulang dari catatan yang dihitung (aturan 1), tidak disimpan sebagai hasil (diubah 28 Nov, atas persetujuan).
3. Tiap 30 hari penuh tanpa pelanggaran baru, 1 poin dikurangi dari catatan aktif tertua. Hitungan hari bersih mulai dari tanggal kejadian terakhir.
4. Poin hangus saat catatannya berumur lebih dari 90 hari. Riwayat tetap tersimpan.
5. Sanksi tangga dibuat saat sebuah catatan membuat total aktif naik ke ambang yang lebih tinggi.
6. Penurunan poin tidak membatalkan sanksi atau denda yang sudah jatuh.
7. Pelanggaran dengan sanksi langsung membuat surat itu sendiri; bila tangga memberi surat yang sama pada catatan yang sama, hanya satu yang dibuat.
8. Denda per satuan (mis. tamu menginap Rp300.000/malam) = nominal × jumlah satuan, terlepas dari poin.

**Agar riwayat tidak berubah:** setiap catatan menyalin kode, poin, denda per satuan, masa hangus, dan hari bersih yang berlaku saat dibuat. Mengubah aturan hanya memengaruhi catatan baru. Tangga sanksi dipakai saat sanksi dibuat, lalu hasilnya disalin ke baris sanksi.

## Alur satu pelanggaran
`dicatat` → admin mengirim pesan WA lalu menandai **sudah diberitahu** → masa keberatan 48 jam
- tanpa keberatan → **berlaku**
- ada keberatan → ditahan → owner memutuskan: **berlaku** atau **dibatalkan**

Selama belum berlaku: poin tidak dihitung dan denda tidak ditagih. Jam keberatan baru berjalan setelah ditandai sudah diberitahu.
Tidak ada edit isi atau hapus. Salah catat = **void** dengan alasan, lalu catat ulang. Void atau pembatalan membatalkan sanksinya dan memunculkan daftar sanksi sesudahnya yang perlu ditinjau; denda yang sudah dibayar dikoreksi lewat void jurnal.
Menu edit yang sekarang untuk `pelanggaran-peraturan` dilepas.

## Perubahan database (migrasi 040)
- `aturan_pelanggaran`: kolom sesuai "Daftar pelanggaran".
- `tangga_sanksi`: `ambang` (unik), nama, denda, tindakan, pesan.
- Angka umum: baris `app_config` berawalan `poin_`.
- `pelanggaran_peraturan`, kolom baru: aturan_id, kode, poin, poin_eskalasi dan jendela_eskalasi_hari (salinan aturan, bukan hasil hitung), jumlah_satuan, denda_satuan, masa_hangus_hari, hari_bersih, jam, area, bukti_url, saksi, diberitahu_pada, keberatan_pada, keberatan_alasan, status, diputus_oleh, diputus_pada, void_pada, void_oleh, void_alasan. Kolom lama tetap; catatan lama tidak berpoin.
- `sanksi_penghuni`: id, id_penghuni, pelanggaran_id, jenis (tangga/langsung/satuan), ambang, nama, denda, jatuh_tempo, status (belum_dilaksanakan/selesai/dibatalkan), dibayar_pada, jurnal_id. Unik `(pelanggaran_id, jenis, ambang)` supaya proses ulang tidak menagih dua kali.
- Semua perubahan status masuk `audit_log`.

## Keuangan
Denda yang belum dibayar hanya tercatat di `sanksi_penghuni` (tidak dijurnal). Saat ditandai dibayar: jurnal debit kas/bank, kredit 4102 Denda, satu kali per baris sanksi.
Laporan bulanan: denda jatuh, dibayar, belum dibayar, dibatalkan, dan pengeluaran kebersihan yang ditandai "dibiayai dana denda" (kotak centang di form Pengeluaran). Tidak ada akun baru.

## Akses
| Aksi | Owner | Admin | Penghuni |
|---|---|---|---|
| Atur aturan, tangga, angka | ya | lihat | tidak |
| Catat, tandai diberitahu, catat keberatan | ya | ya | tidak |
| Putuskan keberatan, void | ya | tidak | tidak |
| Tandai denda dibayar | ya | ya | tidak |
| Lihat poin | semua | semua | miliknya sendiri |

## Tampilan
- **Ops:** form catat (pilih kode, poin terisi otomatis, bukti wajib, pratinjau "total menjadi X, sanksi Y" sebelum simpan), antrean tindak lanjut, kartu poin per penghuni, tombol salin pesan WA.
- **Dashboard owner:** tambahan peringatan management by exception: belum diberitahu > 24 jam, keberatan lewat batas keputusan, denda lewat jatuh tempo, penghuni di tingkat SP III atau lebih, usulan pengakhiran sewa. Aturan "pelanggaran berulang" yang sekarang diganti peringatan berbasis poin.
- **Laporan:** Owner Review dan Kinerja Admin memuat kode, poin, sanksi, dan rekap denda.
- **Teman Rara:** poin aktif, riwayat sendiri (kode, tanggal, bukti, poin, kapan hangus), sanksi dan denda. Keberatan disampaikan lewat WA dan dicatat admin. Server menyaring berdasarkan sesi penghuni; identitas pelapor dan saksi tidak dikirim.

## Tahapan (tiap tahap bisa dirilis sendiri)
1. **Aturan dan mesin hitung:** migrasi 040, halaman Aturan Poin, fungsi hitung. Tes penerimaan = simulasi bagian 8 yang disesuaikan dengan tabel tangga.
2. **Pencatatan:** form baru, bukti, pemberitahuan WA, keberatan, void.
3. **Denda:** daftar tagihan, pembayaran dan jurnal, rekap laporan.
4. **Owner:** kartu poin, peringatan, bagian laporan.
5. **Teman Rara:** halaman poin (repo dan sesi terpisah).

Tahap 1–4 jangan diaktifkan ke penghuni sebelum tanggal mulai berlaku.

### Hasil simulasi yang harus diluluskan
| Kasus | Hasil menurut tabel tangga |
|---|---|
| Dina, R1 sekali | 1 poin, pengingat |
| Rani, R1 tgl 3 dan tgl 6 | 3 poin (termasuk eskalasi), SP I |
| Sari, S1 | 2 poin, pengingat II; setelah 30 hari bersih 1 poin |
| Tika, tamu menginap 2 malam | tanpa poin, denda Rp600.000 |
| Maya, naik bertahap sampai 5 | poin 4: Rp100.000 + SP II; poin 5: SP III; total denda Rp100.000 |
| Nina, keberatan diterima | dibatalkan, tanpa poin dan denda |
| Lala, S3 lalu meminjamkan kunci | 3 poin, SP I (satu surat) |

## Pilihan yang saya tetapkan (periksa)
- Jam keberatan dihitung sejak ditandai sudah diberitahu.
- Pengakhiran sewa hanya berupa usulan di dashboard; keputusan tetap di owner.
- "Berulang" pada pelanggaran berat = kejadian ke-2; tamu menginap = ke-3.
- Ganti rugi kerusakan diisi manual per kejadian.
- Poin menempel pada `id_penghuni`; penghuni yang mendaftar ulang mendapat ID baru dan mulai dari nol.
- Teman Rara tahap pertama hanya menampilkan, belum bisa mengajukan keberatan.

## Keputusan tambahan (disetujui 28 Nov)
1. **Melompati tingkat berdenda** (mis. dari 3 langsung ke 5): semua denda tingkat yang dilewati tetap ditagih, dengan satu surat tertinggi.
2. **Merusak/menutupi CCTV:** 4 poin (SP II dan denda), mengikuti angka "setara 4 poin".
3. **Isi awal:** daftar di draf dipakai sebagai isi awal dan bisa diubah dari menu. Komentar terbuka (R3, R4) diselesaikan sebelum diberlakukan ke penghuni.

Dokumen ini **disetujui** 28 November 2026.

## Catatan untuk tahap 2
- **Eskalasi** dihitung ulang (diputuskan 28 Nov): hasilnya tidak bergantung urutan catatan diproses, dan void ikut menghapus tambahannya. Sanksi yang sudah dibuat tidak berubah sendiri.
- **Sanksi untuk catatan yang diinput mundur atau berubah karena hitung ulang:** tahap 2 memerlukan fungsi yang menelusuri semua catatan berurutan dan memberi total sebelum dan sesudah tiap catatan, lalu membandingkannya dengan sanksi yang sudah ada.

## Sebelum diberlakukan (di luar kode)
- Perbaiki simulasi di dokumen sumber supaya sama dengan tabel tangga.
- Peraturan final dilampirkan ke kontrak sewa dan disetujui penghuni, termasuk lokasi CCTV, tujuan, dan siapa yang bisa mengaksesnya.
- Denda dan pengakhiran sewa punya akibat hukum; minta ditinjau orang yang paham hukum sewa dan perlindungan konsumen (lihat Kuliah Manajemen Jilid 4 Bab 16).
- Bukti memuat data pribadi: batasi akses dan tetapkan masa simpannya.
