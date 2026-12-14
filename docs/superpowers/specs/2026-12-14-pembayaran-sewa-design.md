# Desain ulang pembayaran sewa

2026-12-14. Status: menunggu persetujuan pemilik.

> **Sebagian sudah diganti.** Pemilik memutuskan tabel dibuat ulang dari nol. Alur di bawah tetap berlaku; bacalah 1110 = 1003, 2105 = 2004, 2104 = 2005, `payment` = `akt_alokasi`, `jurnal_transaksi` = `akt_transaksi` + `akt_jurnal`. Batasan "tanpa tabel baru" dan tabel pembaca lama gugur. Lihat [desain menu Keuangan](2026-12-14-keuangan-design.md).

## Tujuan

Pencatatan lebih efisien, sesuai kaidah akuntansi (acuan usulan: SAK EMKM, akrual), dan laporan keuangan terbentuk otomatis dari jurnal.

## Cakupan

Masuk: tagihan sewa, pemotongan DP, penerimaan penuh atau cicilan, verifikasi bukti, kwitansi, void, dan pembaca data yang terdampak.

Tidak masuk (tahap berikutnya): penerimaan non-sewa (denda, selisih ganti kamar, pendapatan lain), pengeluaran, deposit jaminan, tutup buku.

Dokumen ini bagian sewa dari [desain menu Keuangan](2026-12-14-keuangan-design.md). Form sewa berada di menu itu, dan setiap input manual wajib berlampiran bukti.

Batasan: bagian sewa sendiri tidak butuh tabel baru. Aplikasi Teman Rara tidak diubah. Data lama tidak dimigrasi.

## Pendekatan

| | Isi | Timbal balik |
|---|---|---|
| A (dipilih) | Tabel tetap, alur dan aturan jurnal dibenahi | Cepat; data pembayaran tetap tersebar di invoice, payment, jurnal |
| B | Tabel tagihan, penerimaan, dan jurnal berkepala | Paling rapi; perlu tabel baru dan pemindahan data |
| C | Software akuntansi luar | Kaidah terjamin; biaya langganan dan integrasi |

## Alur

```mermaid
flowchart TD
    A["1. Terbitkan tagihan sewa<br/>Dr Piutang / Cr Diterima di muka"] --> B["2. Potong DP, jika ada<br/>Dr Deposit / Cr Piutang"]
    B --> C{"Dibayar sekarang?"}
    C -- "Belum" --> W["Menunggu"]
    W --> F["3a. Form admin"]
    W --> P["3b. Bukti dari penghuni<br/>admin isi nominal dan akun kas"]
    C -- "Ya" --> F
    F --> T["4. terimaPembayaran<br/>Dr Kas/Bank / Cr Piutang<br/>nominal penuh atau sebagian"]
    P --> T
    T --> L{"Sisa = 0?"}
    L -- "Ya" --> Y["Lunas<br/>tanggal_pembayaran diisi"]
    L -- "Tidak" --> N["Cicilan<br/>sisa tetap piutang"]
    N --> W
    Y --> K["5. Kwitansi"]
    N --> K
```

## Aturan data

**Tagihan** = satu baris `invoice_sewa`, `tanggal_pembayaran` kosong sampai lunas.

Jurnal saat terbit, `grup_id` = nomor invoice:

- Dr 1110 / Cr 2105: subtotal dikurangi diskon
- Dr 5129 / Cr 2105: diskon
- Dr 1110 / Cr 2106: pajak
- Dr 2105 / Cr 4101 per bulan dan Dr 2105 / Cr 4102 untuk denda, sama seperti sekarang

**Penerimaan** = satu baris `payment` per uang masuk, `id_payment` = `<no invoice>-B1`, `-B2`, dst.

- Jurnal Dr kas / Cr 1110, `grup_id` = `id_payment`.
- Status `Partial` selama belum lunas. Saat lunas, semua baris invoice itu jadi `Paid`.
- Sisa = `grand_total` dikurangi jumlah `payment` yang tidak `Cancelled`. Nominal di atas sisa ditolak.
- Nominal default = sisa, jadi bayar lunas cukup sekali tekan.

**DP** adalah uang muka sewa, bukan deposit jaminan (diputuskan pemilik 2026-12-14). Penerimaan DP: Dr kas / Cr 2105 (`barisJurnalDp` sekarang mengkredit 2104, ini yang diubah). Di laporan arus kas, DP jadi masuk penerimaan sewa, bukan titipan. Deposit jaminan tetap di 2104.

Saat tagihan sewa pertama terbit, DP yang tertaut ke penghuni dipotong: baris `payment` `<no invoice>-DP` dan jurnal Dr 2105 / Cr 1110 dengan `grup_id` `DPPAKAI-<no invoice DP>`. Jurnal aktif bergrup itu menandai DP sudah dipakai. DP lama yang jurnalnya di 2104 tidak dimigrasi dan dipotong dari 2104.

Belum tercakup: DP dari booking yang batal (dikembalikan atau hangus).

**Satu fungsi** `terimaPembayaran` dipakai form admin dan verifikasi bukti. Semua tulisan dalam satu transaksi. Akun kas wajib di kedua pintu.

**Void**

- Void kwitansi: balik jurnalnya, `payment` jadi `Cancelled`, status lunas dihitung ulang.
- Void tagihan: hanya kalau tidak ada kwitansi aktif. Kalau ada, void kwitansinya dulu.
- Koreksi tagihan: ikut aturan void di atas.

## Pembaca yang harus disesuaikan

| Berkas | Sekarang | Seharusnya |
|---|---|---|
| `pembayaran-sewa.ts` cek tumpang tindih dan isi otomatis periode | membaca `payment` | membaca `invoice_sewa` yang tidak void, supaya tagihan belum lunas tidak terbit dua kali |
| `tunggakan.ts` (checkout) | hanya `payment` `Paid` | ditambah sisa piutang semua tagihan penghuni, tanpa menghitung periode yang sama dua kali |
| `views/load.ts` jatuh tempo dashboard | semua invoice dianggap sudah dibayar | hanya invoice yang `tanggal_pembayaran`-nya terisi |
| `pengingat/db.ts` | sudah benar untuk lunas | pesan menyebut sisa tagihan kalau sudah dicicil |
| `invoice/edit.ts` | satu payment per invoice | banyak kwitansi |
| `invoice/template.ts` | invoice selalu lunas | status belum lunas, cicilan, lunas; bentuk kwitansi |
| `verifikasi-bukti/route.ts` | menulis payment dan jurnal sendiri | memanggil `terimaPembayaran` |

## Keputusan yang kuambil sendiri, tolong cek

1. Grafik pendapatan vs beban memasangkan uang masuk dengan bulan lewat teks "Terima sewa ...". Cicilan merusak pemasangan itu, jadi transaksi baru tampil menurut bulan sewanya, bukan tanggal uang diterima.
2. Jurnal tagihan bertanggal saat diterbitkan.
3. Bayar lunas di tempat mengirim satu email invoice berstatus lunas. Tagihan belum lunas mengirim invoice, tiap cicilan mengirim kwitansi.
4. Teman Rara menampilkan tagihan yang dicicil sebagai belum lunas, karena hanya membaca `tanggal_pembayaran`.
5. Tagihan diterbitkan manual oleh admin, tidak otomatis bulanan.

## Selesai kalau

Tes untuk: lunas langsung, dua cicilan sampai lunas, nominal melebihi sisa ditolak, potong DP sekali saja, void kwitansi, tagihan ganda ditolak. Di setiap kasus saldo 1110 milik tagihan itu sama dengan sisanya.
