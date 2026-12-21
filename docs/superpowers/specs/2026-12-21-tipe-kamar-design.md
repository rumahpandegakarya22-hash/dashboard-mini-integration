# Desain: Tipe Kamar dengan Harga Sendiri

Tanggal: 2026-12-21
Status: draf, menunggu persetujuan

## Tujuan dan alasan

Saat ini tipe kamar hanya berupa teks bebas di kolom `kamar.tipe_kamar`. Harga disimpan per baris kamar, lalu diedit per tipe dan ditulis ulang ke semua kamar bertipe sama (`src/app/api/ops/admin/kamar/route.ts`). Pola ini rawan: kalau satu baris kamar tidak ikut tertulis, harga invoice bisa salah tanpa ada peringatan.

Tujuan: tipe kamar menjadi entitas sendiri dengan harga, fasilitas, dan luas. Kamar merujuk ke satu tipe. Harga hanya disimpan sekali, di tipe.

## Non-goals

- Harga khusus per kamar (override). Keputusan: tidak ada. Harga selalu milik tipe.
- Mengubah invoice yang sudah terbit. Invoice sudah menyimpan `harga_kamar`, `subtotal`, dan `grand_total` sendiri (`src/lib/invoice/data.ts`), jadi perubahan harga tipe tidak mengubah riwayat.
- Pindah ke sistem tipe lain (misalnya landing page A/B/C). Itu tetap terpisah.

## Pilihan yang sudah diputuskan

- **Pilihan A**: tabel master `tipe_kamar`, dan `kamar` memakai foreign key `tipe_id`.
- Dipilih karena kode `master.ts` dan API harga sudah mengasumsikan harga seragam per tipe. Desain ini membuat asumsi itu dijamin oleh database.

## Model data

Tabel baru `tipe_kamar`:

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | INTEGER PK | |
| `nama` | TEXT UNIQUE NOT NULL | Nama tipe, misalnya "Tipe A" |
| `harga_bulan` | INTEGER | Tarif 1 bulan. Dasar DP (50%) |
| `harga_2bulan` | INTEGER | |
| `harga_3bulan` | INTEGER | |
| `harga_6bulan` | INTEGER | |
| `harga_9bulan` | INTEGER | |
| `harga_tahun` | INTEGER | |
| `luas_m2` | REAL | Opsional |
| `fasilitas` | TEXT | Opsional |

Perubahan pada tabel `kamar`:
- Tambah `tipe_id INTEGER REFERENCES tipe_kamar(id)`, boleh NULL (kamar tanpa tipe tetap diizinkan, seperti sekarang).
- Kolom `tipe_kamar` (teks) **dipertahankan** sebagai nama tipe, supaya 14 file yang membacanya tidak rusak pada tahap ini. Diisi dari `tipe_kamar.nama`.
- Kolom `harga_*` di `kamar` berhenti dipakai setelah pembacaan dipindah. Dihapus di tahap terpisah, setelah semua pembaca sudah pindah dan sudah diverifikasi.

*Keputusan saya*: kolom teks `tipe_kamar` dan harga di `kamar` tidak langsung dihapus, supaya migrasi bisa bertahap dan aman.

## Migrasi data

1. Buat tabel `tipe_kamar`.
2. Isi dari data yang ada: satu baris per nilai `DISTINCT tipe_kamar` yang tidak kosong. Harga diambil dari baris pertama tiap tipe, sama seperti aturan `master.ts` sekarang.
3. Tambah `kamar.tipe_id` dan isi dari pencocokan nama.
4. Cek hasil: jumlah kamar per tipe harus sama sebelum dan sesudah. Kalau ada kamar dengan harga berbeda dalam satu tipe, laporkan dulu sebelum lanjut (sudah ada indikator `tidakSeragam` di API).
5. Sebelum migrasi jalankan, buat backup database Turso.

Nomor migrasi: `db/migrasi/007_tipe_kamar.sql`. Menyusul `006_kamar_harga_log.sql`.

## Perubahan perilaku

- **Simpan harga**: `PATCH` tidak lagi menulis ke banyak baris kamar. Cukup satu `UPDATE tipe_kamar WHERE id = ?`.
- **Log harga**: trigger `kamar_harga_log` di `kamar` dipindah ke `tipe_kamar`. *Keputusan saya*: log tetap memakai tabel yang sama, berisi nama tipe, tanpa `no_kamar`. Tidak ada log per kamar lagi.
- **Cache**: kunci Redis `master:rooms`, `master:invoice-sewa`, dan `master:invoice-dp` tetap dihapus setiap kali harga atau tipe berubah.
- **Hak akses**: hanya Owner, sama seperti sekarang (`requireOwner`). *Keputusan saya*.
- **Hapus tipe**: hanya boleh jika tidak ada kamar yang memakainya. Kalau masih dipakai, tolak dengan pesan yang jelas.

## Fitur yang dibangun (MVP)

1. Daftar tipe kamar beserta harga dan jumlah kamar.
2. Tambah tipe baru (nama, enam tarif, luas, fasilitas).
3. Edit harga dan data tipe.
4. Hapus tipe, hanya jika kosong.
5. Atur tipe untuk tiap kamar, lewat pilihan dropdown.

Di luar MVP: tipe bertingkat, foto per tipe, riwayat perubahan di UI.

## Bagian yang ikut berubah (14 file)

Pembaca harga yang harus pindah ke join `tipe_kamar`:
- `src/lib/master.ts`
- `src/lib/modules/handlers/pembayaran-sewa-preview.ts`
- `src/lib/dashboard/compute.ts`
- `src/lib/bi/etl/harga.ts` dan `sumber.ts`
- `src/app/api/ops/admin/kamar/route.ts`
- `src/components/KamarHargaPanel.tsx`
- dan file lain di daftar pencarian `harga_bulan`

Pembaca nama tipe (`tipe_kamar` teks) tidak perlu diubah pada tahap ini.

## Batasan

- Database Turso dipakai bersama. Migrasi harus diuji dulu di data salinan.
- Properti A (30 kamar, okupansi 100%) jadi prioritas. Perubahan tidak boleh mengganggu tagihan yang sedang berjalan.
- Data di database saat ini adalah data dummy sebagian. Angka hasil migrasi belum boleh dianggap benar sebelum diverifikasi.

## Yang tetap diserahkan ke builder

- Urutan tahap: migrasi data dulu, baru pindah pembaca satu per satu, lalu hapus kolom lama.
- Cara menguji: unit test untuk migrasi dan `master.ts`, dan e2e untuk form tipe.

## Catatan review

Dibaca ulang sendiri, belum lewat subagent. Pertanyaan yang tersisa hanya tiga keputusan bertanda *Keputusan saya*. Semuanya bisa diubah kalau kamu mau.
