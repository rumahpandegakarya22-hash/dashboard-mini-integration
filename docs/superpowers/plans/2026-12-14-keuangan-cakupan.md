# Cakupan peralihan: semua yang menyentuh data keuangan lama

Diperiksa 2026-12-14 pada repo ini dan `teman-rara` (`D:\Web App KTD\Teman Rara\teman-rara`, `master`). Diminta pemilik: semua harus membaca sistem keuangan baru. **Belum ada satu pun yang pindah**; daftar ini memastikan tiap berkas punya rencana.

## Teman Rara (aplikasi penghuni)

Tidak membaca jurnal atau COA. Yang dibaca: `invoice_sewa` dan `payment`.

| Berkas | Sekarang | Sesudah |
|---|---|---|
| `src/lib/tenant.ts` | dibayar = jumlah `payment` Paid; lunas bila `tanggal_pembayaran` terisi | total, dibayar, sisa, void dari view `akt_tagihan_saldo` |
| `src/lib/jobs.ts` (pengingat) | belum lunas bila `tanggal_pembayaran` kosong | `sisa > 0` dari view itu |
| `src/app/kamar/actions.ts` | cek void di `invoice_sewa` | cek void dari view itu |
| `src/db/schema.ts`, `tests/` | tanpa tabel `akt_*` | tambah definisi view |

`invoice_sewa` tetap dipakai untuk rincian tagihan (harga, listrik, nomor) dan kaitan bukti transfer (`tr_payment_proof`). Perubahan di balik `BUKU_BARU`, dipasang sebelum peralihan dan dinyalakan bersamaan. Ini rilis terpisah di repo dan hosting lain.

## Repo ini

| Berkas | Peran | Rencana |
|---|---|---|
| `modules/handlers/pembayaran-sewa.ts`, `-preview.ts` | tulis invoice, payment, jurnal | 2 |
| `api/ops/verifikasi-bukti` | tulis payment, jurnal | 2 |
| `invoice/edit.ts`, `invoice/data.ts`, `api/ops/admin/riwayat-pembayaran` (+`bukti`) | koreksi, void, riwayat | 2 |
| `jurnal.ts`, `koreksi.ts`, `modules/edit-jurnal.ts`, `modules/edit.ts` | susun dan koreksi jurnal | 2 (diganti pembalik) |
| `deposit.ts`, `api/ops/admin/deposit`, `approval-kondisi` | deposit, potong deposit | 2 |
| `tunggakan.ts`, `pengingat/db.ts`, `tautkan-dp.ts` | tunggakan, pengingat, DP | 2 |
| `poin/layanan.ts` (`sanksi_penghuni`) | denda jadi tagihan | 2 |
| `modules/handlers/pendapatan-non-sewa.ts`, `aktivitas-finansial.ts` | form lama | dimatikan di 5 |
| `modules/handlers/pengeluaran.ts` | form lama | diganti menu 1; lihat celah 1 |
| `laporan/penyusutan.ts`, `api/ops/admin/aset-tetap` | penyusutan | 3 |
| `modules/handlers/beban-dimuka.ts` | dibayar di muka | 4 |
| `laporan/generator.ts`, `laporan-bulanan/builders/{keuangan,owner,kpi}.ts`, `analitik/ambil.ts` | laporan | 1b |
| `dashboard/source.ts`, `views/load.ts`, `views/hydrate.ts`, `views/tanggal-bayar.ts`, `kpi.ts`, `beban-dimuka-db.ts` | dashboard | 5 |
| `master.ts` | pilihan akun dari `coa` | 5 (celah 2) |
| `pengecualian/ambil.ts` | baca invoice | 5 (celah 2) |
| `scripts/rekonsiliasi-*.ts` | cocokkan data lama | 5: dipensiunkan |
| `privasi/penghuni.ts` | hapus data pribadi penghuni | 5 (celah 3) |

## Pengingat jatuh tempo

| Pengingat | Penerima, jadwal | Definisi sekarang |
|---|---|---|
| Web App: `api/cron/pengingat-tagihan` + `pengingat/db.ts` | pengelola (Telegram), Vercel Cron | `periode_akhir` invoice terbayar terakhir |
| Teman Rara: `lib/jobs.ts` + `cron-worker` | penghuni (push), Cloudflare | invoice tanpa `tanggal_pembayaran`; data sekarang tidak punya yang seperti itu, jadi tidak pernah terkirim |
| n8n: "Kost - Notifikasi Jatuh Tempo Mingguan" | pengelola (Telegram), Senin 08:00 | SQL sendiri ke Turso, definisi sama dengan Web App |

**Diputuskan pemilik 2026-12-14:**

- Web App: pengingat mulai H-3 (sudah berjalan begitu).
- Teman Rara dan n8n: **aturan lama dipertahankan** (Teman Rara H-7, H-3, H-1, H, H+3, H+7; n8n tiap Senin, jendela 7 hari). Tidak ada perubahan jadwal.
- n8n tetap membaca `invoice_sewa`, yang terus ditulis sistem baru; ia tidak mengetahui sisa cicilan.

**Jatuh tempo (diputuskan pemilik): akhir periode sewa yang sedang berjalan.** Contoh: sewa berakhir 29 Januari, pengingat Teman Rara muncul 22 Januari (H-7). Artinya dihitung dari periode terakhir yang sudah lunas, walau tagihan periode berikutnya sudah terbit dan belum dibayar.

Akibatnya `teman-rara/src/lib/jobs.ts` harus mengambil periode terakhir yang lunas, bukan invoice tanpa `tanggal_pembayaran` (yang sekarang membuat push tidak pernah terkirim). Jadwal H-nya tetap. Teks push menyebut akhir sewa, bukan nominal invoice yang sudah dibayar. Rencana 5, Task 5.

## Celah yang ditemukan saat pemeriksaan

1. Form pengeluaran lama juga menutup work order (`selesaikanWoBiaya`) dan membuat nomor nota per divisi. Form baru belum. Wajib ada sebelum form lama dimatikan.
2. `master.ts` dan `pengecualian/ambil.ts` sebelumnya tidak ada di rencana mana pun.
3. Jurnal baru tidak bisa diubah, sedangkan keterangannya memuat nama penghuni. Penghapusan data pribadi harus diputuskan caranya.
4. Riwayat tagihan: 3 dari 87 invoice bertanda lunas tanpa catatan pembayaran. Bila status dihitung dari pelunasan, ketiganya muncul sebagai tunggakan di Teman Rara. Perlu keputusan pemilik di rencana 5.

## Penjaga sebelum menu lama dimatikan

- Tes di repo ini dan `teman-rara` yang memindai `src` dan gagal bila masih ada baca atau tulis `jurnal_transaksi`, `coa`, atau status dari `payment`, di luar `akuntansi/salin.ts`.
- Untuk tiap penghuni aktif, total, dibayar, dan sisa di Teman Rara sama sebelum dan sesudah `BUKU_BARU`.
- Laporan lama dan baru sama untuk tiap bulan (rencana 1b).
