# Catatan Teknis — Keputusan Desain Fitur

Ringkasan tujuan dan keputusan tiap fitur yang sudah dibangun. Kode adalah sumber kebenaran; catatan ini menjelaskan *kenapa*. Dirangkum 2026-12-09 dari spesifikasi dan rencana lama (isi lengkap ada di riwayat Git).

---

## Workstream A — Setting Landing Page (Design)

Tanggal: 2026-08-12
Status: disetujui untuk implementasi (menunggu review spec)

### Konteks & temuan

- Admin konten landing ada di Mini App: `src/app/(ops)/ops/admin/landing-page/LandingPageAdmin.tsx` + API `src/app/api/ops/landing-page/route.ts`.
- Situs publik landing = repo terpisah `D:/Web App KTD/Landing Page Kost/kostku-landing` (Next.js 16 + Drizzle), **berbagi DB Turso yang sama**.
- Landing page **100% DB-driven** — tidak ada foto hardcoded (`public/` cuma SVG default Next.js). Sumber tiap foto:
  - Hero background = `galleryPhotos[0]` (foto galeri pertama, implisit) — via `app/_property-page.tsx` + `lib/data.ts`.
  - Galeri = `landing_gallery_photos`.
  - Poster video tour = `landing_properties.tour_video_poster_url` (fallback `gallery[0]`).
  - Kartu kamar = `landing_rooms.photo_url`.
  - Kartu fasilitas = `landing_facilities.photo_url`.
  - Location = `maps_embed_url` (iframe, bukan foto).
- API PUT sudah mendukung update semua child table (route.ts baris 61-67) — **backend edit sudah lengkap**.

### Masalah yang diselesaikan

1. Belum ada tombol Edit di 6 tab child (Kamar, Fasilitas, FAQ, Highlight, Galeri, Testimoni) — hanya Add + Delete.
2. Foto tak berlabel: user tak tahu foto mana dipakai di section mana pada landing page.
3. Hero photo tak bisa diset langsung — diam-diam mengambil foto galeri pertama.


---

### Workstream C — Sistem Akuntansi PSAK (Analisis + Desain)

Tanggal: 2026-08-12
Sumber referensi: Spreadsheet "Laporan Keuangan" (ID `1oLGpqG8bv5a4b-H2GhKMbgcqyKZXLhRioTK3gCZQcxI`, milik user, read-only).

### Arsitektur spreadsheet referensi

Sheet: Petunjuk, Pengaturan, Transaksi, Jurnal Umum, Buku Besar, Neraca Saldo, Daftar Akun, Input Sewa Dimuka, Laba Rugi, Neraca, Arus Kas.

Alur data:
```
Transaksi → Neraca Saldo (mesin hitung per akun) → Laba Rugi / Neraca / Arus Kas
Jurnal Umum & Buku Besar baca langsung dari Transaksi
```

Prinsip periode:
- **Laba Rugi & Arus Kas** = arus SELAMA bulan terpilih.
- **Neraca & Neraca Saldo** = posisi SAMPAI akhir bulan terpilih.
- Saldo kas awal & laba ditahan dihitung otomatis dari transaksi SEBELUM periode.

Cek kebenaran (harus 0): Neraca Saldo Debit=Kredit; Neraca Aset−Pasiva=0; Arus Kas vs saldo kas=0.

### Model pencatatan (Transaksi)

Kolom input: `Tanggal | Akun Debit | Akun Kredit | Nominal | Keterangan` (sisanya turunan).
**1 baris = 1 jurnal seimbang** (double-entry). Ini **sama persis** dengan tabel Turso `jurnal_transaksi(tanggal, akun_debit_kode, akun_kredit_kode, nominal, keterangan)`.


---

### Rancangan: Generate Laporan Otomatis dari Database + Template

Status: **DRAFT, keputusan inti sudah dijawab (bagian 9), menunggu persetujuan akhir dokumen ini.** Belum ada kode yang ditulis.
Tanggal: 2 November 2026 · Properti: A (Kost Tiga Dara Putri UGM)

### Tujuan

Laporan bulanan yang sekarang ada di Google Drive (57 file Google Docs) dihasilkan otomatis dari Turso, dengan tampilan dan susunan **sama persis** dengan contoh di Drive. Staf tidak lagi menyusun laporan manual.

Bukan tujuan: mengubah isi/format laporan, membuat laporan Properti B, mengganti modul laporan keuangan formal (Laba Rugi, Arus Kas, Neraca) yang sudah ada di `src/lib/laporan`.

### Hasil membaca Drive

Tiga folder, 57 Google Doc, semuanya berukuran kecil (0,6 sampai 8 KB teks). Periode Mei sampai Oktober 2026. Banyak file Juni ada 2 sampai 3 versi (tanda template diperbaiki bertahap). Folder `Kebersihan` di folder 2 kosong.

| Folder | Isi | Jumlah | Template |
|---|---|---|---|
| 1. Laporan Kerja Divisi | Admin, Finance, Marketing, operasional, Sales | 22 | berbasis daftar tugas (logbook) |
| 2. Laporan Kinerja | Admin, Keuangan, Marketing, Operasional, Sales | 28 | berbasis metrik dari data |
| 3. Owner Review | satu laporan gabungan untuk pemilik | 7 | ringkasan eksekutif 6 bagian |

Dari sini ada **3 keluarga laporan, 11 template**:

### Keluarga A: Laporan Pekerjaan Bulanan (folder 1, divisi Admin/Keuangan/Marketing/Sales)
Satu tata letak untuk empat divisi, hanya nama divisi dan nama staf yang beda.
- Judul: `LAPORAN PEKERJAAN BULANAN` / `DIVISI {X} — KOST TIGA DARA` / `Periode: {Bulan Tahun}` / `Tanggal dibuat: dd/mm/yyyy`
- A. RINGKASAN: tabel Indikator|Jumlah (Total Pekerjaan, Selesai, Proses, Tertunda, Persentase Selesai)
- B. RINCIAN PEKERJAAN: kolom No, Tanggal, Pekerjaan, Bidang, PIC, Deadline, Status. Bila kosong: satu baris `(tidak ada data pada periode ini)`
- C. CATATAN / KENDALA: dua baris titik-titik untuk diisi tangan
- Tanda tangan: `Dibuat oleh, Staf {DIVISI}` dan `Disetujui oleh, Pengelola`

### Keluarga B: Laporan Kerja Operasional dan Laporan Kinerja per divisi
- **Operasional (folder 1)** ada dua gaya. Gaya "hitung tugas" (dipakai Juli sampai Oktober, tampak hasil generator): Ringkasan Eksekutif per sub-divisi (Maintenance, Inspeksi, Kebersihan) dengan kolom Total Task/Complete/In Progress/Pending/Lewat Deadline, lalu bagian A, B, C per sub-divisi. Gaya "kaya" (satu file Juni, tampak disunting manual): ringkasan naratif, tabel perawatan preventif dan perbaikan korektif berbiaya, rekap pengeluaran, catatan dan rekomendasi.
- **Kinerja (folder 2)**, header `LAPORAN KINERJA {DIVISI}` / `Kost Tiga Dara Putri UGM` / `Periode | Dibuat: dd/mm/yyyy hh:mm`:
  - Admin: A Feedback Penghuni, B Pelanggaran Peraturan, C Logbook Kecelakaan Kerja, lalu Lampiran 1 sampai 3 (detail logbook)
  - Keuangan: A Arus Kas, B Laba/Rugi, C Pengeluaran per Kategori, D Rincian Transaksi (Tgl, Debit, Kredit, Nominal, Keterangan)
  - Marketing: A Akuisisi Leads, B Kinerja Konten Sosmed, C Kinerja Kampanye/Promosi
  - Operasional (Inspeksi & Maintenance): A Inspeksi Harian, B Perawatan Preventif, C Perbaikan Korektif, D Total Pengeluaran
  - Sales: A Aktivitas Booking (+ tabel Tgl, Nama, Kamar, Status, Harga, Sumber), B Aktivitas Survey/Leads
  - Tanda tangan: `Dibuat oleh, Staf Divisi` dan `Mengetahui, Pengelola Kost`

### Keluarga C: Owner Review Bulanan (folder 3)
Header `KOST TIGA DARA PUTRI UGM` / `Laporan Owner Review Bulanan` / `Periode` / `Dibuat otomatis {tanggal} · Sumber: ...`. Enam bagian: 1 Ringkasan Eksekutif (bullet), 2 Hunian & Penyewa (penghuni baru, penghuni keluar), 3 Keuangan (indikator + rincian transaksi), 4 Operasional (indikator + rincian pekerjaan), 5 Marketing, 6 Kualitas Data & Rekomendasi. Footer: `Laporan otomatis · ... · Hanya memuat data dalam periode laporan.`

### Gaya visual (diambil dari ekspor HTML Drive)
- Divisi dan Kinerja: Arial 11 pt, judul 20 sampai 26 pt, tabel border hitam 1 pt, sel header berlatar biru muda `#d9e2f3` (Keluarga A), margin 72 pt (1 inci), nama kertas A4 diasumsikan.
- Owner Review: font judul Poppins, isi Lato, palet merah `#9e2227` / `#c92d31`, latar `#f8e9e9`, border `#e3d9d7`, teks `#33302f`, margin 54 pt.
- Operasional gaya kaya: Arial + Georgia, header tabel `#efefef`, border `#888888`.
- Detail pixel per template diverifikasi saat membangun, dengan membandingkan render PDF terhadap tangkapan layar dokumen Drive.


---

### Kalkulator Analisis Bisnis (Owner) — Design

Tanggal: 2026-11-26 · Branch: `feat/kalkulator-bisnis` · Status: menunggu persetujuan

### Maksud

Owner punya spreadsheet "kalkulator Keuangan Kost Tiga Dara" untuk menghitung biaya listrik, biaya operasional, BEP, margin, payback, ROI, CAC, dan OER. Formulanya banyak yang salah (lihat §3) dan sebagian angka diketik manual sehingga tidak ikut berubah. Kalkulator ini dipindah ke Dashboard sebagai menu **khusus Owner**: simulator interaktif (slider, checkbox, input angka) dengan grafik, bisa dibuka di laptop dan HP, dengan formula yang sudah dibetulkan.

### Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
- Semua hitungan spreadsheet tersedia, dengan formula yang benar dan satuan yang konsisten (bulanan vs tahunan dipisah tegas).
- Setiap angka turunan dihitung dari input. Tidak ada angka hasil yang diketik manual.
- Interaktif: hasil dan grafik berubah langsung saat input digeser atau dicentang.
- Skenario bisa disimpan, dibuka lagi, diduplikasi, dan dihapus.
- Hanya role `owner` yang bisa melihat menu, membuka halaman, dan memanggil API-nya.
- Responsif: nyaman dipakai di laptop dan HP.

**Bukan tujuan (MVP)**
- Mengambil data riil dari database (kamar, jurnal, aset). Owner memilih pendekatan A (simulator manual).
- Membandingkan dua skenario berdampingan, ekspor PDF/Excel, berbagi skenario ke role lain.
- Perhitungan pajak yang rinci. Yang disediakan hanya persentase opsional atas pendapatan.

**Anti-tujuan** (gagal walaupun "jalan")
- Pengawas atau role lain bisa membuka kalkulator.
- Ada angka hasil yang tidak sinkron dengan inputnya, mengulang masalah sheet.
- Bulanan dan tahunan tercampur dalam satu angka.
- Tampilannya berbeda gaya dari dashboard yang sudah ada.


---

### Desain: Pengingat Jatuh Tempo di Mini App

Tanggal: 27 November 2026. Status: disetujui, sudah diimplementasikan; belum di-deploy.

### Tujuan

Admin, Owner, dan Sales melihat di beranda Mini App (`/ops`) siapa yang perlu ditagih, lalu menghubungi penghuni lewat WhatsApp dengan draft yang sudah terisi. Admin diingatkan lewat Telegram tanpa harus membuka web.

Di luar lingkup: kirim WhatsApp otomatis, status "sudah dibroadcast", nominal tagihan, perubahan di Teman Rara.

### Dasar jatuh tempo

- Hanya penghuni aktif (ada di `active_tenant`). Penghuni yang sudah check-out tidak muncul.
- Jatuh tempo = `periode_akhir` paling akhir dari `invoice_sewa` penghuni itu yang `tanggal_pembayaran`-nya terisi dan `void_pada` kosong. Kalau ada dua dengan tanggal sama, dipakai `id` terbesar.
- Penghuni tanpa invoice seperti itu tidak muncul.
- Setelah pembayaran berikutnya dicatat, jatuh temponya maju dan namanya hilang dari daftar. Void invoice memundurkannya lagi.
- "Hari ini" dihitung dalam GMT+7, tidak bergantung zona waktu server.


---

### Desain: Analitik Visual Owner

Disetujui di chat 28 November 2026 (pendekatan A, ditambah: komplain jadi Pareto, grafik mengikuti kaidah umum, histogram demografi).

### Tujuan
Owner melihat data operasional dalam grafik standar manajemen, di dashboard dan di PDF Owner Review.
Referensi: Kuliah Manajemen Jilid 1 Bab 3.2 (pemilihan grafik) dan Jilid 2 Bab 5.2 (produktivitas).

Bukan tujuan: perubahan skema, library grafik baru, akses untuk Pengawas atau role lain.

### Pendekatan
- A (dipilih): satu modul hitung murni, dashboard digambar komponen React, PDF digambar SVG string.
- B (ditolak): satu SVG untuk keduanya; teks mengecil di HP.
- Library grafik (ditolak): PDF tetap butuh penggambar sendiri.

Posisi dan skala grafik dihitung satu kali (`tata-letak.ts`), dipakai kedua penggambar.


---

### Desain: Management by Exception (Owner)

Disetujui di chat 28 November 2026: khusus owner, semua batas bisa diatur dari menu, sistem poin pelanggaran dikerjakan terpisah.
Referensi: Kuliah Manajemen Jilid 1 Bab 1.6 dan Jilid 4 Bab 14.8 (Key Risk Indicators).

### Tujuan
Owner melihat paling atas hanya hal yang melewati batas toleransi.
Bukan tujuan: notifikasi (email/WA), poin pelanggaran, peringatan untuk role lain, perubahan skema.

### Pendekatan
Satu modul aturan murni (`src/lib/pengecualian/susun.ts`) dipakai Overview owner dan Owner Review.
Batas disimpan di `kpi_target` (kunci `mbe_*`), diubah di halaman Target KPI, bagian yang hanya terlihat owner.


---

### Desain: Sistem Poin Pelanggaran

Status: **disetujui 28 November 2026**. Belum ada kode atau perubahan database.
Sumber aturan: Google Doc `Contoh_Sistem_Sanksi_Kost_Tiga_Dara` (draf, diubah 6 Nov 2026) dan `Improvement Peraturan Kost`.

### Tujuan
Standar terukur, bukti wajib, dan sanksi bertingkat yang diterapkan sama ke semua penghuni.
Semua angka aturan bisa diatur dari menu. Penghuni melihat poinnya di Teman Rara.

Bukan tujuan: pemutusan sewa otomatis, penagihan denda otomatis lewat payment gateway, CCTV atau unggah rekaman otomatis.

### Keputusan (28 Nov)
- Sanksi: peringatan dan denda uang.
- Bila tabel tangga (bagian 3) berbeda dengan simulasi (bagian 8), **tabel yang benar**.
- Poin turun dengan dua aturan: berkurang bertahap saat bersih, dan hangus karena umur.
- Mencapai tingkat berdenda lagi karena pelanggaran baru = denda baru. Satu catatan tidak pernah menagih dua kali.
- Denda dibayar masuk akun 4102 Denda; laporan bulanan merinci denda dan pemakaiannya untuk kebersihan.
- Penghuni melihat poin di Teman Rara.


---

### Desain: Key Risk Indicator (KRI) Perawatan

Tanggal: 9 Desember 2026. Status: disetujui di chat 9 Desember 2026.

### Tujuan
Owner dan Operasional melihat perawatan atau inspeksi rutin yang sudah lewat jadwalnya (servis AC, inspeksi kelistrikan, dan sejenisnya) sebelum jadi kerusakan. Peringatan muncul sebelum jatuh tempo, tetap tampil selama belum dikerjakan, dan ikut terkirim ke Telegram.

Bukan tujuan: KRI di luar perawatan (keuangan, penghuni), penjadwalan otomatis tiket, WhatsApp atau email, KRI per unit/kamar, peringatan di PDF laporan bulanan.
Gagal bila: peringatan tampil "aman" padahal datanya tidak ada, atau staf harus mengisi data dua kali.

### Keputusan (atas persetujuan di chat 9 Desember 2026)
- Daftar aturan KRI terpisah, dikelola Owner.
- Basis "kapan terakhir" = tiket Perawatan Preventif yang sudah ada. Staf tidak memilih KRI dan tidak mengisi form baru.
- Peringatan muncul di Owner dan Operasional, dengan peringatan akan datang.
- Telegram: ditambahkan ke cron yang sudah ada, satu proses, pesan terpisah dari pengingat tagihan.


---

## Business Analytics (`/bi`) — catatan teknis

Sub-app khusus Owner, setara Dashboard/Ops/Inventory. Spec: `docs/superpowers/specs/2026-12-17-business-analytics-design.md`.

### Database BI terpisah
- Database Turso **baru**, bukan tabel tambahan di database operasional. Skema ada di `db-bi/migrasi/*.sql` (star schema: `dim_*`, `fact_*`, `agg_bulanan`, `skenario`).
- Variabel lingkungan: `BI_TURSO_DATABASE_URL`, `BI_TURSO_AUTH_TOKEN`, `BI_SALT` (garam pseudonim penyewa; jangan diganti setelah data terisi, kunci `dim_tenant` ikut berubah).
- Sumber data (`etl_source`) menyimpan **nama** variabel, bukan nilainya. Hanya nama berawalan `TURSO_` atau `BI_SRC_` yang diterima (`src/lib/bi/sumber-db.ts`).
- Terapkan skema: `npm run migrate:bi` (dry-run) lalu `npm run migrate:bi -- --commit`.

### Aliran data
- Tombol "Segarkan data" di `/bi` memanggil `POST /api/bi/segarkan` satu langkah per permintaan (dim, harga, okupansi, sewa, keuangan, maintenance, funnel, agregat). Tidak ada cron harian.
- ETL hanya membaca tabel `akt_*` dan tabel operasional yang masih hidup, **tidak** membaca tabel warisan (`payment`, `jurnal_transaksi`, `coa`, `income_non_rent`). Daftar kolom yang dibaca ada di `KONTRAK` (`src/lib/bi/etl/sumber.ts`); bila kolom sumber berubah, langkah berhenti dan tercatat di `dq_check`.
- Data pribadi tidak masuk database BI: tidak ada nama, nomor HP, atau email.
- Riwayat harga kamar dicatat trigger `trg_kamar_harga_log` (migrasi operasional `db/migrasi/006_kamar_harga_log.sql`) dan direkonstruksi dari invoice/booking untuk masa sebelumnya, dengan kolom `keyakinan`.

### Urutan langkah ETL
`dim` (dimensi tanggal, lokasi, kamar SCD2, penyewa, akun) → `harga` (riwayat harga kamar) → `okupansi` → `sewa` → `keuangan` (tagihan, pembayaran, beban, pendapatan) → `maintenance` → `funnel` → `agregat` (`agg_bulanan`). Tiap langkah memeriksa `KONTRAK` lebih dulu; bila kolom sumber berubah, langkah berstatus `berhenti` dan tidak menulis apa pun. Setiap langkah mencatat satu baris `etl_run` dan hasil cek mutu di `dq_check`.

### Menambah sumber Properti B
1. Siapkan database operasional Properti B dengan skema yang sama, dan isi dua variabel baru berawalan `BI_SRC_` (mis. `BI_SRC_B_URL`, `BI_SRC_B_TOKEN`).
2. Tambah satu baris di `etl_source` dengan `env_url`/`env_token` berisi **nama** variabel itu dan `location_key = 2`, lalu ubah `dim_location` Properti B dari `rencana` menjadi `operasional`.
3. Rute `/api/bi/segarkan` kini hanya memakai sumber aktif pertama; menjalankan lebih dari satu sumber memerlukan perubahan rute dan `LANGKAH` (belum dibuat, karena Properti B belum punya data).

### Properti B
Berstatus `rencana`: tidak punya data operasional, halaman Ringkasan tidak menampilkan angka untuknya, dan mode gabungan hanya menjumlahkan lokasi `operasional`.

### Kalkulator Bisnis dipindah ke BI
- Halaman: `/bi/kalkulator`. `/dashboard/kalkulator` mengalihkan ke sana. Menu Kalkulator dihapus dari Dashboard; menu Analitik tetap di Dashboard.
- Kode: `src/lib/bi/kalkulator/`, `src/components/bi/kalkulator/`, API `GET/POST/PUT /api/bi/kalkulator`.
- Penyimpanan: tabel `skenario` di database BI (`template = 'kalkulator_kost'`, `input` = JSON data). Tabel lama `kalkulator_skenario` di database operasional **tidak dihapus**.
- Salin skenario lama: `npm run salin:kalkulator` (dry-run, hanya menghitung), lalu `npm run salin:kalkulator -- --commit`. Aman diulang; baris yang sudah disalin dilewati.
- Setelah skenario terverifikasi ada di BI, tabel `kalkulator_skenario` dan `db/schema/037_kalkulator_skenario.sql` boleh dihapus dalam perubahan terpisah.

### Studi Kelayakan (`/bi/kelayakan`)
Menghitung kelayakan investasi bisnis apa pun (bukan hanya kost). Kode: `src/lib/bi/kelayakan/`, UI: `src/components/bi/kelayakan/`, API: `/api/bi/kelayakan`.

- **Model:** arus kas bulanan (modal, pendapatan dengan ramp-up dan pertumbuhan, biaya tetap dan persen pendapatan) → NPV, IRR, payback, ROI untuk tiga skenario (pengali pendapatan, biaya, modal, dan geser bulan mulai), sensitivitas ±20% (tornado), dan Monte Carlo berbenih (segitiga atau seragam).
- **Penyederhanaan yang tampil di UI:** pajak = persen × laba bulanan positif, tanpa penyusutan dan tanpa kompensasi rugi. Diskonto 12% dan faktor tiga skenario hanyalah angka awal, ubah sesuai keyakinan Owner.
- **Tidak terdefinisi:** IRR dan payback `null` bila arus kas tidak berganti tanda atau modal tidak kembali; UI menulis "tidak terdefinisi". Template kosong menampilkan "Isi data untuk melihat hasil".
- **Batas:** body 65.536 byte, 100 skenario aktif, horizon 1–180 bulan, 50 item per daftar, diskonto dan pajak 0–100%, faktor skenario 0–5, simulasi 100–20.000 iterasi (server memakai 2.000, benih = id skenario).
- **Penyimpanan:** tabel `skenario` (`template = 'kelayakan'`, `input` = `{input, spekMc}`) dan `skenario_hasil`. Server selalu menghitung ulang sebelum menyimpan; hasil dari klien tidak dipercaya dan tidak diterima.
- **Lokasi:** skenario boleh tanpa lokasi atau terikat satu lokasi (termasuk Properti B yang masih rencana). Filter lokasi tidak menyembunyikan skenario tanpa lokasi.
- **Angka awal dari data:** tombol "Isi angka awal dari data" menyalin rata-rata hingga 12 bulan terakhir `agg_bulanan` ke item baru bertanda "(salinan data)". Hanya untuk lokasi operasional; salinan, bukan tautan.

### Evaluasi (`/bi/evaluasi`)
Tiga analisis atas data BI lokasi operasional: pertumbuhan, harga vs segmen, elastisitas. Kode: `src/lib/bi/evaluasi/` (statistik murni di `pertumbuhan.ts`, `harga-segmen.ts`, `elastisitas.ts`; pembaca data di `muat.ts`), UI di `src/components/bi/evaluasi/`. Hanya membaca database BI; satu-satunya tulisan adalah catatan peristiwa (`/api/bi/peristiwa`).

- **Pertumbuhan:** YoY membandingkan bulan dengan bulan yang sama tahun lalu; `persen` bernilai `null` bila tahun lalu 0 atau tidak ada. Butuh 13 bulan agregat, kalau kurang tampil "belum cukup (terkumpul X dari 13 bulan)". Dekomposisi: tarif per hari terisi `T = pendapatan sewa / hari terisi`; `volume = (D1 − D0) × T0`, `tarif = (T1 − T0) × D1`, jumlahnya persis selisih pendapatan sewa.
- **Harga vs segmen:** kurva kemauan membayar = proporsi budget prospek (90 hari terakhir) ≥ harga, selalu berlabel "estimasi niat (bukan perilaku)". Budget kosong atau 0 dihitung terpisah ("tanpa budget"). Posisi harga butuh ≥ 20 sampel. Segmen hanya `pekerjaan` (Karyawati/Mahasiswi); `institusi`, `program_studi`, `asal_daerah`, nama, dan kontak tidak disalin ke BI. Hari terisi per segmen dihitung dari periode tagihan sewa (`fact_rentals`), akhir periode eksklusif.
- **Elastisitas:** elastisitas busur titik tengah dengan Q = booking / prospek per interval harga tier 1. Tampil hanya bila `periksaKecukupan` lolos (`ATURAN_BAWAAN` di `elastisitas.ts`: ≥ 3 perubahan harga berjarak ≥ 30 hari pada tipe kamar yang sama, ≥ 20 prospek per rentang, rentang tidak memuat peristiwa di `peristiwa_harga`). Bila tidak lolos, halaman menampilkan kemajuan, rentang yang kurang prospek, dan rentang yang terganggu peristiwa. Ambang adalah pilihan spec, bukan hasil pengukuran: periksa dengan `npx tsx scripts/cek-data-evaluasi.ts` setelah data nyata terkumpul sebelum mengubahnya.
- **Batasan tafsir:** semua tab memuat "korelasi bukan sebab-akibat". Harga yang naik bersamaan dengan konversi turun tidak membuktikan harga penyebabnya (musim, promosi, dan renovasi ikut bermain; catat sebagai peristiwa). Properti B (rencana) hanya menampilkan keterangan rencana. Mode Gabungan memakai lokasi operasional pertama.
- **Migrasi:** `db-bi/migrasi/007_agg_pendapatan_sewa.sql` menambah `agg_bulanan.pendapatan_sewa`; terisi pada "Segarkan data" berikutnya (langkah `agregat`). Segmen penghuni diisi di langkah `dim` dari `tr_pendaftaran.pekerjaan` (kontrak ETL bertambah `tr_pendaftaran`).

### Backup database BI
Cron backup mingguan yang sudah ada (`/api/cron/backup`) memuat tiga target: `utama`, `inventory`, dan `bi`. Setiap target menghasilkan satu berkas terenkripsi di Drive (`bi.sql.gz.enc`) yang ditimpa tiap kali; versi lama ada di "Kelola versi" Drive. Target BI dipakai bila `BI_TURSO_DATABASE_URL` dan `BI_TURSO_AUTH_TOKEN` terisi; kalau kosong, target dilewati dan cron tidak gagal. Tidak ada cron baru: refresh data BI tetap lewat tombol.

Memulihkan: ambil `bi.sql.gz.enc` dari Drive, dekripsi dengan `BACKUP_KEY`, jalankan hasilnya (`executeMultiple`) pada berkas SQLite atau database Turso kosong, lalu bandingkan jumlah baris tiap tabel (terutama `skenario`, `skenario_hasil`, `peristiwa_harga`, `kpi_definition`). Tes `src/lib/backup/bi.test.ts` melakukan pemulihan ini terhadap skema BI dan memastikan jumlah baris sama. Latih pemulihan sekali dengan berkas nyata setelah backup pertama yang memuat BI.
