# Desain: Analitik Visual Owner

Disetujui di chat 28 November 2026 (pendekatan A, ditambah: komplain jadi Pareto, grafik mengikuti kaidah umum, histogram demografi).

## Tujuan
Owner melihat data operasional dalam grafik standar manajemen, di dashboard dan di PDF Owner Review.
Referensi: Kuliah Manajemen Jilid 1 Bab 3.2 (pemilihan grafik) dan Jilid 2 Bab 5.2 (produktivitas).

Bukan tujuan: perubahan skema, library grafik baru, akses untuk Pengawas atau role lain.

## Pendekatan
- A (dipilih): satu modul hitung murni, dashboard digambar komponen React, PDF digambar SVG string.
- B (ditolak): satu SVG untuk keduanya; teks mengecil di HP.
- Library grafik (ditolak): PDF tetap butuh penggambar sendiri.

Posisi dan skala grafik dihitung satu kali (`tata-letak.ts`), dipakai kedua penggambar.

## Penempatan
- Dashboard: `/dashboard/analitik`, hanya owner. Pilihan rentang 6/12/24 bulan, bawaan 12.
- PDF: bab "8. Analitik Visual" di Owner Review, mulai halaman baru, 12 bulan sampai bulan laporan.

## Grafik
| Grafik | Aturan data |
|---|---|
| Tren okupansi (line) | Kamar terisi akhir bulan / jumlah kamar. Bulan sebelum catatan pertama kosong. Bulan berjalan per hari ini. |
| Pareto komplain | `tenant_complain` tipe Komplain, tidak Dibatalkan, per kategori |
| Pareto biaya perbaikan | `maintenance_cm.biaya` per kategori, menurut `tanggal_kerusakan` |
| Pareto biaya perawatan | `maintenance_pm.biaya` per kategori, menurut `tanggal_lapor` |
| Beban bulanan (stacked bar) | Akun tipe Beban (debit - kredit), tanpa Beban Diskon. 5 akun terbesar + Lainnya |
| Histogram lama tinggal | Masa tinggal yang beririsan dengan rentang, bulan penuh sampai akhir rentang |
| Histogram respons perbaikan | `ditindak_pada - lapor_pada`, jam |
| Histogram respons pengaduan | `responded_at - reported_at`, jam |
| Histogram usia saat ini | `active_tenant.tanggal_lahir`, usia per akhir rentang |
| Histogram usia saat masuk | usia pada `tanggal_masuk` |
| Output operasional (stacked bar) | CM selesai, PM selesai (menurut `tanggal_selesai`), inspeksi fasilitas + kebersihan, work order Complete selain tujuan Admin |
| Produktivitas (line) | Tenaga kerja = output per Rp1 jt akun 5104. Multifaktor = output per Rp1 jt beban tanpa diskon dan bunga. Pertumbuhan bulan ke bulan di tabel |

Usia hanya bisa dihitung untuk penghuni yang sekarang aktif: baris `active_tenant` dihapus saat check-out.

## Kaidah grafik
- Judul, judul sumbu X dan Y, sumbu Y mulai dari nol.
- Pareto: batang urut turun ("Lainnya" terakhir), sumbu kanan kumulatif 0-100%, garis bantu 80%.
- Histogram: jumlah kelas Sturges `k = ceil(1 + 3,322 log10 n)`, lebar kelas dibulatkan, batang rapat,
  tabel distribusi frekuensi (kelas, frekuensi, relatif, kumulatif), n, mean, median, min, maks.
  Data bulat (bulan, tahun) memakai kelas "a-b"; data kontinu (jam) memakai "a - <b".
- Data kosong ditampilkan sebagai keadaan kosong, bukan nol.

## Rencana kerja
1. `src/lib/analitik/statistik.ts` (kelas histogram, Pareto) + tes dulu.
2. `src/lib/analitik/susun.ts` (baris mentah ke spesifikasi grafik) + tes; `ambil.ts` (query).
3. `src/lib/analitik/tata-letak.ts` (geometri) + tes.
4. `GrafikAnalitik.tsx`, halaman dashboard, menu owner.
5. SVG untuk PDF, bab 8 di Owner Review.
6. Typecheck, tes, build, cek tampilan desktop, HP, dan PDF.
