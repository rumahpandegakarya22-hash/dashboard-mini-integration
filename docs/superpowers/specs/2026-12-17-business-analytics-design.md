# Business Analytics (sub-app BI) — rancangan

Tanggal: 2026-12-17 (revisi 2). Status: menunggu persetujuan. Acuan: `BI_Business_Analytics_System_Kost.md` (bagian 3, 6, 7, 9, 12) dan arahan owner di percakapan.

## Maksud

Owner butuh satu tempat untuk **menghitung dan menilai bisnis**, dipakai saat ada keputusan, bukan pemantauan harian (itu sudah ada di Dashboard).

- **Ekspansi:** kelayakan reposisi Properti B menjadi kost premium (renovasi kamar, ganti segmen) atau membuka lini bisnis lain.
- **Evaluasi:** pertumbuhan tahun ke tahun, harga sewa vs segmen, elastisitas penghuni.
- **General industri:** mesin hitung tidak terikat ke kost. Kost hanya satu jenis sumber data.
- **Pilih lokasi:** semua tampilan bisa difilter ke Properti A, Properti B, atau gabungan.

## Tujuan, non-tujuan, anti-tujuan

Tujuan:
- Sub-app `/bi`, sejajar Inventory, Ops, Dashboard. Akses Owner saja.
- **Database Turso baru yang terpisah penuh** dari database operasional (URL, token, dan env sendiri), berbentuk data mart bergaya star schema.
- ETL dari database operasional ke database BI yang dijalankan **hanya lewat tombol "Segarkan data"** (tanpa cron), lengkap dengan log dan pengecekan kualitas data.
- Seluruh Kalkulator Bisnis pindah ke BI.
- Studi Kelayakan (NPV, IRR, payback, sensitivitas, Monte Carlo) untuk bisnis apa pun.
- Modul Evaluasi kost.

Non-tujuan:
- Data kompetitor dan pasar (tabel `fact_market` disiapkan, isinya belakangan).
- Python atau n8n. Perhitungan di SQL dan TypeScript.
- Menambah kolom properti ke database operasional. Itu pekerjaan lain.

Anti-tujuan (gagal walau jalan):
- BI menulis ke database operasional, atau simulasi mengubah data nyata.
- Angka *actual*, *forecast*, *scenario*, dan *target* tercampur (dokumen bagian 3.5 dan 12 butir 5).
- Menu Analitik di Dashboard atau laporan bulanan owner ikut rusak.
- Data pribadi penghuni (nama, nopol, kontak) masuk database BI.

## Keputusan owner

1. Sumber data terhubung ke data kost, mesin hitung general.
2. Seluruh isi Kalkulator Bisnis pindah ke BI. Menu Analitik tetap di Dashboard.
3. Parameter operasional tetap di web app lama. BI memakai salinannya.
4. **Turso baru**, benar-benar database lain, bukan tabel baru di database yang sama. Harus rapi, andal, dan siap diperbesar.
5. Bisa memilih data Properti A atau B.
6. Properti B masih rencana, belum punya data operasional. Sistemnya akan diduplikasi dari Properti A.
7. **Tanpa cron.** Data BI diperbarui hanya lewat tombol "Segarkan data".
8. **Riwayat harga harus dirancang cukup**, bukan diharapkan cukup (bagian "Riwayat harga").

## Fakta kode yang mempengaruhi rancangan (sudah diperiksa)

- Database operasional hanya satu properti (A, 30 kamar). Tabel `kamar` tidak punya kolom properti. Audit 9 Desember mencatat "tidak ada kolom `properti_id` di mana pun".
- Harga kamar ditentukan per `tipe_kamar` dan **ditimpa** saat berubah. Satu-satunya jalur kode yang mengubahnya: `UPDATE kamar SET <kolom harga> WHERE tipe_kamar = ?` di `src/app/api/ops/admin/kamar/route.ts`. Tidak ada tabel riwayat harga.
- Jejak harga yang ditagih ada di `invoice_sewa` (`harga_sewa`, `periode_awal`, `tipe_kamar`, abaikan baris `void_pada` terisi), `invoice_dp` (`harga_kamar`), dan `booking` (`harga_disepakati`, `tanggal_booking`). Ketiganya **masih ditulis** sesudah peralihan buku baru: `invoice_sewa` dan `invoice_dp` oleh `lib/akuntansi/terbit-sewa.ts`, `booking` oleh `lib/modules/handlers/penghuni-baru.ts`. Isi datanya belum diperiksa (data dummy).
- **Pembukuan baru (`akt_*`) sudah aktif di produksi** sejak 2026-12-16 (`BUKU_BARU=1`). Modul lama `pembayaran-sewa`, `pendapatan-non-sewa`, `aktivitas-finansial`, `pengeluaran` dijawab 410. Tabel lama `payment`, `jurnal_transaksi`, `coa`, `income_non_rent` adalah warisan yang akan dihapus (tugas 8 rencana peralihan, menunggu sebulan pemakaian). **BI tidak boleh membaca tabel warisan itu.** Riwayat lama sudah disalin ke `akt_*` oleh proses peralihan.
- `leads` ditulis oleh `lib/modules/handlers/leads.ts` dan rute `api/dashboard/leads/chat`; `survey` lewat form registry modul. `waiting_list` dibaca Dashboard tetapi penulisnya tidak ditemukan di repo ini (kemungkinan aplikasi Teman Rara); BI hanya membacanya.
- Sisi permintaan ada di `leads` (`tanggal`, `kamar_dicari`, `budget`, `status_leads`), `survey` (`tanggal_survey`, `kamar_ditinjau`, `hasil_survey`, `keberatan_kendala`), `booking` (`status_booking`, `alasan_cancel`), dan `waiting_list` (`tipe`, `budget_max`, `status`, tanpa tanggal terstruktur).
- Klien Turso (`src/lib/core/turso.ts`) membaca `TURSO_DATABASE_URL` dan `TURSO_AUTH_TOKEN`. Database BI memakai variabel berbeda dan klien sendiri.
- Cron Vercel sudah dipakai fitur lain, tetapi ETL BI sengaja tidak memakainya (keputusan owner: refresh hanya lewat tombol).
- Sudah ada pelari migrasi (`src/lib/db/migrasi.ts`, tabel `schema_migrations`) dan SQL migrasi di `db/migrasi/`.
- Laporan bulanan owner hanya memakai `ambilAnalitik`, yang tidak pindah.
- Dashboard SSR membaca 15 tabel penuh per render (audit). Alasan tambahan memisahkan beban analitik.

## Pendekatan yang dipertimbangkan

1. **Database Turso baru + data mart star schema + ETL + mesin hitung murni (dipilih).** Sesuai dokumen bagian 6.3, 6.4, dan 7.
2. Tabel baru di database yang sama. Ditolak oleh owner.
3. Memperluas kalkulator lama. Ditolak: kalkulatornya terikat ke tipe kamar dan alat listrik.
4. Layanan Python terpisah. Ditunda: server kedua dan deploy kedua belum perlu. Monte Carlo ribuan iterasi cukup di TypeScript.

## Rancangan database BI

Prinsip: SQL yang portabel (tanpa fitur khusus SQLite yang menyulitkan pindah ke Postgres), kunci surrogate di dimensi, setiap tabel fakta membawa `location_key`, `label`, dan `sumber`.

### Lapisan meta
- `schema_migrations`: versi skema BI.
- `etl_source`: daftar sumber data. Isi awal: satu baris, database operasional Properti A. Setiap sumber punya nama env untuk URL dan token, dan dipetakan ke satu `location_key`.
- `etl_run`: satu baris per proses: sumber, tabel, mulai, selesai, baris masuk, baris gagal, status, pesan galat.
- `dq_check`: hasil pengecekan kualitas per proses (lihat bagian ETL).
- `kpi_definition`: nama, rumus, satuan, versi, tanggal berlaku. Mengubah rumus berarti baris baru, bukan menimpa (dokumen bagian 12 butir 1).

### Dimensi
- `dim_date`: tanggal, minggu, bulan, kuartal, tahun, akhir pekan, libur, periode akademik.
- `dim_location`: A, B, dan lokasi masa depan. Kolom: `location_key`, `location_id`, nama, area, `industri` (kost, kafe, dan seterusnya), `status` (`operasional` atau `rencana`), `start_operation_date`. Properti B berstatus `rencana`.
- `dim_room`: tipe 2 (SCD) dengan `valid_from` dan `valid_to`: tipe, luas, fasilitas, `rentable_flag`. Kamar renovasi menjadi baris baru, sehingga analisis masa lalu tidak memakai kondisi terbaru.
- `harga_kamar_riwayat`: tipe kamar, lokasi, jenis harga (1, 2, 3, 6, 9, 12 bulan), nominal, `valid_from`, `valid_to`, `asal` (`log`, `snapshot`, `rekonstruksi_invoice`, `rekonstruksi_booking`, `manual`), dan `keyakinan` (tinggi untuk `log`, sedang untuk `snapshot`, rendah untuk rekonstruksi). Sumber utama elastisitas. Lihat bagian "Riwayat harga".
- `peristiwa_harga`: catatan manual faktor pengganggu pada tanggal tertentu (renovasi, promosi, perubahan fasilitas, musim). Dipakai untuk menandai periode yang tidak boleh dibandingkan begitu saja.
- `dim_tenant`: kunci pseudonim (hash dari ID operasional), segmen, sumber akuisisi. **Tanpa nama, nopol, dan kontak.**
- `dim_account`: kode akun, nama, kelompok, kategori laporan, `capex_opex`.

### Fakta
- `fact_occupancy`: kamar × tanggal (harian). Status, `available_flag`, `occupied_flag`.
- `fact_rentals`: kontrak atau periode sewa. Harga kontrak, diskon, sewa bersih, status.
- `fact_payments`: tagihan dan pembayaran: jatuh tempo, tanggal bayar, jumlah, status.
- `fact_expenses`: pengeluaran per akun, penanda CAPEX atau OPEX.
- `fact_maintenance`: tiket, biaya, jam penyelesaian.
- `fact_market`: disiapkan kosong (sumber, tanggal observasi, tingkat kepercayaan).
- `fact_funnel`: satu baris per prospek: tanggal masuk, tahap (lead, survey, booking, batal), tipe kamar yang dicari, `budget` (dari `leads` dan `waiting_list`), harga yang berlaku saat itu, alasan batal, sumber lead. Tanpa nama dan kontak. Sisi permintaan untuk elastisitas dan kemauan membayar.
- Kolom wajib di semua fakta: `location_key`, `label` (`actual`, `forecast`, `scenario`, `target`), `sumber` (`etl` atau `manual`), `etl_run_id`.

### Agregat
- `agg_bulanan` per lokasi dan bulan: pendapatan, biaya, okupansi, RevPAR, collection rate. Dibangun saat ETL supaya halaman BI tidak menghitung dari tabel mentah setiap kali.

### Lapisan skenario (mesin hitung general)
- `skenario`: id, `template` (`kalkulator_kost`, `kelayakan`, `kosong`), `location_key` (boleh kosong), nama, input (JSON), versi, pembuat. Label selalu `scenario`.
- `skenario_hasil`: hasil terhitung per skenario dan versi (NPV, IRR, payback, distribusi Monte Carlo, dan seterusnya).
- Isi `kalkulator_skenario` dari database operasional disalin sekali ke `skenario`.

## ETL

Alur: Extract (SELECT saja dari database operasional) → Transform (bersihkan, samakan kategori, validasi tanggal dan nilai, hapus duplikat, pseudonimkan penghuni) → Load (upsert ke BI, kunci alami = sumber + ID operasional, aman diulang) → Calculate (`agg_bulanan`) → Publish.

- Pemicu: **hanya tombol "Segarkan data"** untuk Owner. Tanpa cron. Halaman BI selalu menampilkan "terakhir diperbarui" dan peringatan bila lebih dari 7 hari (angka 7 pilihan saya).
- Tabel kecil dimuat penuh, tabel besar bertahap berdasarkan tanggal ubah bila ada.
- Pengecekan kualitas per proses (dokumen bagian 9): kamar tidak terisi dan kosong pada waktu yang sama; tanggal mulai dan akhir konsisten; tidak ada invoice ganda; total pembayaran cocok dengan sumber. Hasilnya masuk `dq_check`. Proses yang gagal ditandai, bukan diam-diam dilewati.
- Akses ke sumber hanya baca. Token baca-saja dari Turso akan diverifikasi di rencana kerja; kalau tidak tersedia, kode ETL hanya memakai SELECT dan diuji untuk itu.
- Backup: data BI yang bisa dibangun ulang dari sumber tidak perlu dibackup berat. Yang wajib dibackup: `skenario`, data `manual`, dan `kpi_definition`. Memakai mekanisme `lib/backup` yang sudah ada.

## Sumber ETL (sesudah peralihan buku baru)

Pemetaan sumber hidup di satu berkas (`src/lib/bi/etl/sumber.ts`), bukan tersebar.

| Data BI | Tabel operasional yang dibaca |
|---|---|
| Okupansi, penghuni, kamar | `occupancy_history`, `kamar` |
| Sewa dan kontrak | `booking`, `invoice_sewa` (tanpa baris void) |
| Tagihan, pembayaran, piutang, cicilan | `akt_tagihan`, `akt_alokasi`, view `akt_tagihan_saldo`, `akt_jadwal_cicilan` |
| Pendapatan, beban, kas, CAPEX/OPEX | `akt_transaksi`, `akt_jurnal`, `akt_akun` (aturan CAPEX/OPEX dari `kelompok` dan `arus_kas`, dirumuskan di rencana kerja) |
| Harga | `kamar`, `kamar_harga_log` (baru), `invoice_sewa`, `invoice_dp`, `booking` |
| Prospek | `leads`, `survey`, `booking`, `waiting_list` |
| Maintenance | `maintenance_cm`, `maintenance_pm` |
| **Dilarang dibaca** | `payment`, `jurnal_transaksi`, `coa`, `income_non_rent` (warisan) |

Kontrak sumber: tiap refresh memeriksa dulu bahwa tabel dan kolom yang dibutuhkan ada (`PRAGMA table_info`). Bila refactor di sistem operasional menghapus atau mengubah nama kolom, refresh berhenti untuk tabel itu dan mencatatnya di `dq_check`, bukan menghasilkan angka kosong atau salah dengan diam-diam. Ada tes yang gagal bila `sumber.ts` menyebut tabel warisan.

## Properti A, B, dan skala ke depan

- Properti A: terdaftar di `etl_source`, datanya masuk lewat ETL (label `actual`).
- Properti B: baris di `dim_location` berstatus `rencana`, tanpa sumber ETL. Isinya hanya skenario dan target (label `scenario` dan `target`). Filter "Properti B" menampilkan itu dengan tanda jelas "rencana, bukan data operasional".
- Saat sistem B hidup (duplikasi dari A): tambah satu baris `etl_source` dengan URL dan token env baru, pindahkan `status` B ke `operasional`. Tidak ada perubahan skema. Kalau sistem B memakai database yang sama dengan A dan menambah kolom properti, ETL cukup menambah aturan pemetaan.
- Lokasi atau industri baru: baris baru di `dim_location`, tanpa mengubah skema.
- Filter lokasi: A, B, atau gabungan, di seluruh halaman BI.

## Riwayat harga (dirancang agar cukup)

Masalah: harga ditimpa, dan karena refresh hanya manual, perbandingan snapshot saja akan melewatkan perubahan di antara dua refresh (termasuk harga yang naik lalu dikembalikan). Solusinya berlapis, tiap lapis menutup kelemahan lapis lain:

1. **Rekonstruksi dari transaksi (sekali, saat ETL pertama).** Harga yang benar-benar ditagih per tipe kamar per tanggal dibentuk dari `invoice_sewa` dan `invoice_dp` (harga, periode, tipe kamar) dan `booking` (harga disepakati, tanggal booking). Hasilnya baris `harga_kamar_riwayat` dengan `asal = rekonstruksi_*` dan `keyakinan = rendah`. Ini harga transaksi, bukan harga iklan (dokumen bagian 3.4). Keterbatasan: periode tanpa transaksi tidak bisa direkonstruksi.
2. **Log perubahan tepat waktu (disetujui owner, 2026-12-17).** Perubahan kecil di database operasional: tabel append-only `kamar_harga_log` (tipe kamar, kolom harga, harga lama, harga baru, waktu) dan satu trigger `AFTER UPDATE` pada kolom harga di `kamar`. Trigger dipilih supaya semua jalur perubahan tertangkap, tidak hanya route admin. Tidak mengubah perilaku aplikasi. ETL membaca log ini dan menghasilkan `asal = log`, `keyakinan = tinggi`. Tanpa lapis ini, tanggal perubahan harga tidak pernah tepat.
3. **Snapshot tiap refresh.** Setiap "Segarkan data" membandingkan harga berlaku dengan baris terakhir. Jaring pengaman bila log belum aktif (`asal = snapshot`).
4. **Catatan peristiwa manual** (`peristiwa_harga`) agar renovasi, promosi, dan musim tidak dibaca sebagai efek harga.
5. **Sisi permintaan** (`fact_funnel`) mengikuti harga berlaku saat prospek masuk, sehingga konversi per rentang harga bisa dihitung. `Q` yang dipakai: jumlah booking baru atau tingkat konversi lead ke booking, bukan okupansi (dokumen bagian 5.1).
6. **Kurva kemauan membayar** dari `budget` di leads dan `budget_max` di waiting list: persentase calon penyewa yang budget-nya mencapai suatu harga. Ini estimasi dari pernyataan calon penyewa, bukan perilaku. Dipakai sebagai pengganti saat belum ada cukup perubahan harga, dan selalu berlabel "estimasi niat".

Syarat kecukupan (elastisitas hanya tampil bila terpenuhi, angka awal pilihan saya dan bisa diubah):
- sedikitnya 3 perubahan harga pada tipe kamar yang sama, dengan jarak minimal 1 bulan, dan
- sedikitnya 20 prospek dalam tiap rentang harga yang dibandingkan, dan
- periode yang dibandingkan tidak tumpang tindih dengan `peristiwa_harga`.

Bila syarat belum terpenuhi, halaman menampilkan "data belum cukup" beserta kemajuannya ("2 dari 3 perubahan harga terkumpul") dan memajang kurva kemauan membayar sebagai gantinya. Desain ini menjamin data **terkumpul dengan benar**; ia tidak bisa menciptakan variasi harga yang tidak pernah terjadi.

## Kerangka aplikasi

- Route group `src/app/(bi)/bi/...`, `layout.tsx` dengan gerbang akses Owner (mengikuti `(inventory)/layout.tsx` dan `guard...` di `lib/core/routing.ts`) dan `data-app="bi"` untuk tema.
- Kartu menu baru untuk Owner di menu utama.
- Kode: `src/lib/bi/` (klien database BI, ETL, mesin hitung murni, skema), `src/components/bi/`, `src/app/api/bi/`, `db-bi/migrasi/`.
- Env baru: `BI_TURSO_DATABASE_URL`, `BI_TURSO_AUTH_TOKEN`; ditambah di `.env.example`.

## Modul dan urutan kerja

1. **Pondasi:** database BI, migrasi, `dim_location` (A, B), `dim_date`, kerangka `/bi`, filter lokasi.
2. **ETL Properti A:** dimensi dan fakta inti, `etl_run`, `dq_check`, `agg_bulanan`, tombol segarkan, rekonstruksi riwayat harga, `fact_funnel`. Log perubahan harga di database operasional (tabel `kamar_harga_log` + trigger, disetujui) dikerjakan paling awal di langkah ini lewat file migrasi di `db/migrasi/`, dan dijalankan ke Turso operasional hanya setelah konfirmasi eksplisit saat eksekusi.
3. **Pindah Kalkulator Bisnis:** komponen dan rumus apa adanya, penyimpanan skenario ke `skenario`, rute API ke `api/bi/kalkulator`, hapus dari `config/dashboard-nav.ts`, cabang `view === 'kalkulator'` di `dashboard/[view]/page.tsx`, dan referensi di `dashboard/page.tsx`; alihkan `/dashboard/kalkulator` ke `/bi/kalkulator`; perbarui `docs/CATATAN-TEKNIS.md`. Tabel `kalkulator_skenario` lama baru dihapus setelah salinannya terverifikasi, dan dengan persetujuan owner.
4. **Studi Kelayakan:** NPV, IRR, payback, ROI, sensitivitas, Monte Carlo; tiga skenario; template "Reposisi kost premium" dan "Kosong"; angka awal bisa disalin dari data A.
5. **Evaluasi:** pertumbuhan tahun ke tahun, harga vs segmen, elastisitas. Dirancang setelah riwayat harga dicek, dan elastisitas hanya ditampilkan bila datanya cukup (peringatan dokumen bagian 5.1).

## Catatan risiko

- Database operasional berisi data dummy, jadi hasil evaluasi belum bisa dinilai kebenarannya.
- Rekonstruksi harga hanya sebaik transaksi yang ada; log tepat waktu baru terkumpul sejak aktif.
- Tombol "Segarkan data" berjalan di fungsi serverless Vercel yang punya batas waktu. ETL harus bertahap dan bisa dilanjutkan (rencana kerja memastikannya).
- Worktree di `.claude/worktrees/` memuat salinan kode kalkulator. Tidak disentuh.
- Folder `SETUP/` yang dirujuk `CLAUDE.md` tidak ada di repo, jadi tidak dibaca.

## Keputusan yang saya ambil sendiri (periksa)

- Nama `/bi`, `(bi)`, `db-bi/`, dan env `BI_TURSO_*`.
- Akses Owner saja.
- Satu tabel `dim_location` untuk properti, dengan kolom `industri` dan `status`, tanpa tabel unit bisnis terpisah.
- Okupansi disimpan harian per kamar.
- Skenario sebagai tabel generik berisi JSON, bukan satu tabel per template.
- Penghuni dipseudonimkan dan data pribadi tidak dibawa.
- Peringatan data basi pada 7 hari, dan angka ambang kecukupan elastisitas (3, 1 bulan, 20).
- Cara menyambung sistem B nanti ditunda sampai bentuk sistemnya jelas.
