# Data pribadi penghuni

Dasar hukum: UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi. Pemilik usaha adalah pengendali data. Dokumen ini bukan nasihat hukum.

## Peta data

| Data | Tabel / tempat | Sensitivitas |
|---|---|---|
| Nama, no. HP, email, pekerjaan, asal daerah, tanggal lahir | `active_tenant`, `occupancy_history`, `booking`, `invoice_sewa`, `invoice_dp` | biasa |
| Kontak darurat | `active_tenant` | biasa |
| Tempat dan tanggal lahir | `booking`, `occupancy_history` | biasa |
| NIK, alamat KTP, data wali | tidak disimpan; hanya dipakai saat membuat PDF perjanjian | tinggi |
| Foto KTP / identitas | Google Drive (tautan di `active_tenant.link_identitas`) | tinggi |
| Bukti bayar | Google Drive | sedang |
| Nopol, kendaraan | `active_tenant`, `booking` | biasa |
| Calon penyewa (leads, survei, daftar tunggu) | `leads`, `survey`, `waiting_list` | biasa |
| Pelanggaran dan sanksi | `sanksi_penghuni` | sedang |
| Jejak perubahan | `audit_log` (isi lama/baru dapat memuat data di atas) | sedang |
| Jejak buka berkas | `log_akses_berkas` | rendah |
| Penghuni yang memakai Teman Rara | tabel `tr_*` (hanya bila fitur aktif) | biasa |

Akses berkas pribadi hanya untuk peran yang diizinkan (`src/lib/core/akses-berkas.ts`) dan setiap pembukaan tercatat di `log_akses_berkas` (siapa, kapan, berkas mana).

## Masa simpan

| Data | Disimpan |
|---|---|
| Identitas penghuni | 3 tahun setelah check-out, lalu dianonimkan |
| Data keuangan (invoice, pembayaran, jurnal) | tetap, tanpa identitas setelah anonimisasi; sesuai kewajiban pembukuan |
| `audit_log` isi lama/baru | 12 bulan, lalu dikosongkan |
| `audit_log` baris, `log_akses_berkas` | 24 bulan, lalu dihapus |

Cron harian `/api/cron/pantau` menerapkan pengosongan dan penghapusan log, lalu memberi tahu lewat Telegram bila ada penghuni yang melewati masa simpan. Angka ada di `src/lib/privasi/penghuni.ts` (`RETENSI_TAHUN`) dan `src/lib/privasi/retensi.ts`.

## Permintaan penghuni

Jalankan di komputer Owner dengan `.env.local` yang menunjuk database produksi.

```powershell
npx tsx scripts/hak-data.ts ekspor KTD-2601-001 salinan.json   # salinan data (hak akses)
npx tsx scripts/hak-data.ts anonimkan KTD-2601-001             # lihat rencana
npx tsx scripts/hak-data.ts anonimkan KTD-2601-001 --commit    # lepas identitas
npx tsx scripts/hak-data.ts kedaluwarsa                        # daftar yang lewat masa simpan
```

Anonimisasi hanya untuk penghuni yang sudah check-out. Nama diganti "Penghuni <id>" dan kontak dikosongkan; angka keuangan tetap. Setelahnya **hapus manual** foto KTP dan bukti bayar di Drive (skrip mencetak tautannya). Tiap ekspor dan anonimisasi tercatat di `log_hak_data`.

Jawab permintaan penghuni paling lambat 3 x 24 jam kerja versi internal; batas hukum sesuai peraturan turunan UU PDP.

## Kebocoran data

Bila ada dugaan akses tidak sah: ikuti bagian "Insiden" di `docs/OPERASIONAL.md`, catat waktu dan cakupan data, dan beri tahu penghuni terdampak serta otoritas sesuai ketentuan UU PDP (paling lambat 3 x 24 jam setelah diketahui).
