# Desain: Management by Exception (Owner)

Disetujui di chat 28 November 2026: khusus owner, semua batas bisa diatur dari menu, sistem poin pelanggaran dikerjakan terpisah.
Referensi: Kuliah Manajemen Jilid 1 Bab 1.6 dan Jilid 4 Bab 14.8 (Key Risk Indicators).

## Tujuan
Owner melihat paling atas hanya hal yang melewati batas toleransi.
Bukan tujuan: notifikasi (email/WA), poin pelanggaran, peringatan untuk role lain, perubahan skema.

## Pendekatan
Satu modul aturan murni (`src/lib/pengecualian/susun.ts`) dipakai Overview owner dan Owner Review.
Batas disimpan di `kpi_target` (kunci `mbe_*`), diubah di halaman Target KPI, bagian yang hanya terlihat owner.

## Aturan
| Peringatan | Batas bawaan | Data |
|---|---|---|
| Kecelakaan kerja (31 hari terakhir) | > 0 | `kecelakaan_kerja` |
| Pengaduan belum ditanggapi | > 24 jam | `tenant_complain` tipe Komplain. Tanpa jam: dihitung sejak akhir hari lapor |
| Tiket perbaikan belum ditindak | > 24 jam | `maintenance_cm` tanpa `ditindak_pada`, status belum Proses/Selesai |
| Tiket melewati SLA | Target `sla_hari` | `maintenance_cm` belum selesai |
| Tunggakan sewa | > 7 hari | akhir sewa invoice terakhir penghuni aktif |
| Perawatan preventif terlambat | > 14 hari | `maintenance_pm` belum selesai |
| Sewa berakhir tanpa perpanjangan | > 5 kamar dalam 60 hari | invoice terakhir; penyewa yang invoice terakhirnya 1 bulan tidak dihitung (diubah 28 Nov, atas persetujuan) |
| Pelanggaran berulang | 3 kali dalam 90 hari | `pelanggaran_peraturan` per penghuni |
| KPI di luar target | Target KPI | rumus laporan; dashboard memakai bulan terakhir yang sudah selesai |

Status tiap aturan: lewat batas, aman, atau belum bisa dinilai (datanya tidak ada). Belum bisa dinilai tidak pernah ditampilkan sebagai aman.
Waktu acuan: dashboard = sekarang; laporan = akhir bulan laporan (atau saat dibuat bila lebih awal).

## Tampilan
- Dashboard: panel di atas Overview owner. Gagal memuat ditampilkan sebagai gagal, bukan aman.
- PDF: blok di bawah judul Owner Review, sebelum Ringkasan Eksekutif.
- Rincian maksimal 5 baris per peringatan, sisanya dihitung.

## Rencana kerja
1. Tes lalu modul aturan. 2. Kunci batas di `targets.ts` dan panel. 3. Query. 4. Panel dashboard dan blok PDF. 5. Uji dengan salinan lokal.
