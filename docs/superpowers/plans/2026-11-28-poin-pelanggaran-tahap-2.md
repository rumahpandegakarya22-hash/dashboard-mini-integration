# Poin Pelanggaran Tahap 2: Pencatatan dan Tindak Lanjut

**Spec:** `docs/superpowers/specs/2026-11-28-sistem-poin-pelanggaran-design.md` (disetujui). Pemilik meminta lanjut tahap 2 pada 28 Nov.

**Goal:** Admin mencatat pelanggaran berpoin dengan bukti, memberi tahu penghuni lewat WA, mencatat keberatan. Owner memutuskan dan membatalkan. Sanksi dibuat otomatis tanpa tagihan ganda.

Belum termasuk: pembayaran denda dan jurnal (tahap 3), dashboard dan laporan poin (tahap 4), Teman Rara (tahap 5).

## Global Constraints
- Tanpa dependensi baru. Waktu `nowWib` (`YYYY-MM-DD HH:MM`).
- Catat, beritahu, keberatan, tandai selesai: `owner` dan `admin_finance`. Putuskan keberatan, void, tinjauan: `owner`.
- Semua perubahan masuk `audit_log`. Tidak ada edit isi atau hapus catatan.
- `poin_berlaku_sejak` kosong = **tidak ada** poin dan sanksi. (Mesin hitung menganggap `null` sebagai "semua dihitung", jadi lapisan layanan wajib menangani ini.)
- Migrasi 041 diterapkan ke database aktif hanya saat deploy, sebelum merge.

## Review Focus
1. Catatan mundur memindahkan pencapaian tingkat berdenda: tidak boleh ada denda kedua.
2. Sinkron dijalankan dua kali atau bersamaan: tidak ada sanksi ganda.
3. Sebelum tanggal berlaku (kosong atau catatan lebih lama): tanpa poin dan sanksi.
4. Keberatan sesudah masa keberatan lewat, atau sebelum diberitahu: ditolak.
5. Void catatan: sanksinya batal, catatan lain tidak berubah diam-diam.

## Alur dan aturan
- Status efektif: `dicatat` → `berlaku` otomatis bila sudah diberitahu, tanpa keberatan, dan `jamKeberatan` lewat. Tidak ada cron: disinkronkan setiap kali daftar dibuka dan sebelum setiap aksi.
- Keberatan hanya setelah diberitahu dan sebelum masa keberatan habis. Dengan keberatan, status tetap `dicatat` sampai owner memutuskan.
- Bukti wajib: berkas bukti **atau** nama saksi.
- Tanggal kejadian tidak boleh di masa depan.
- Daftar tinjauan **selalu dihitung** dari sanksi tersimpan dibandingkan dengan yang didukung riwayat (diubah setelah tinjauan: versi selisih per kejadian bisa kehilangan denda dan surat):
  - saat sebuah catatan berlaku, hanya sanksi miliknya yang belum ada dan belum tertutup dibuat otomatis;
  - sanksi tingkat yang tersimpan di catatan lain menutup tingkat yang sama (surat maupun denda tidak ganda);
  - sanksi yang tidak lagi didukung ditampilkan untuk dipertahankan atau dibatalkan;
  - sanksi yang seharusnya ada ditampilkan untuk dibuat atau diabaikan.
- Tangga sanksi disalin ke catatan saat berlaku.
- Void: sanksi milik catatan itu dibatalkan. Void ditolak bila ada dendanya yang sudah dibayar (koreksi jurnal masuk tahap 3).
- Denda: `jatuh_tempo` = tanggal sanksi dibuat + `hariBayarDenda`.

## Perubahan database (migrasi 041)
`pelanggaran_peraturan`: `surat_langsung INTEGER` (salinan aturan), `berlaku_pada TEXT`, `tangga_salinan TEXT`. `sanksi_penghuni`: `dipertahankan INTEGER`.

## Berkas
| Berkas | Isi |
|---|---|
| `db/schema/041_poin_tindak_lanjut.sql` | kolom di atas |
| `src/lib/poin/riwayat.ts` | `harapanSanksi`, `bandingkan`, `jatuhBerlaku` (murni) |
| `src/lib/poin/layanan.ts` | `daftar`, `pratinjau`, `catat`, `beritahu`, `keberatan`, `putuskan`, `batalkanCatatan`, `sinkron`, `selesaikanSanksi`, `tutupTinjauan` |
| `src/app/api/ops/admin/pelanggaran/route.ts` | API |
| `src/components/PelanggaranPanel.tsx` | form + antrean + riwayat per penghuni |
| `src/app/(ops)/ops/m/[id]/page.tsx` | modul `pelanggaran-peraturan` menampilkan panel baru |
| Dilepas | handler dan edit form lama; halaman, API, komponen, dan menu "Jenis Pelanggaran" (jenis kini dari Aturan Poin) |
| Disesuaikan | laporan Admin/Owner dan peringatan "pelanggaran berulang" tidak menghitung catatan void atau dibatalkan |
| Upload | kind `pelanggaran` → `DRIVE_FOLDER_PELANGGARAN`, bila kosong `DRIVE_FOLDER_PENGHUNI` |

## Urutan (TDD)
1. `riwayat.ts` + tes. 2. Migrasi 041 + `layanan.ts` + tes di `:memory:`. 3. API, panel, halaman. 4. Pelepasan form lama dan penyesuaian laporan. 5. Tes penuh, build, preview salinan lokal, tinjauan terpisah.
