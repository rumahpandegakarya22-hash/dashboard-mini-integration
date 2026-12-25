// Registry 14 modul. Definisi field & target sheet dilengkapi di Tahap 2-5.
// id harus konsisten dengan MODULE_ACCESS di lib/roles.ts

import type { FieldDef, FieldOption } from './types';
import { KATEGORI as KATEGORI_PENGADUAN, KELOMPOK, SUBKATEGORI, LABEL_KATEGORI } from '../kategori-pengaduan';
import { JENIS_KEGIATAN, MAKS_FOTO } from '../kegiatan-cleaning/foto';

// Opsi statis modul maintenance (Turso-only, arahan 2026-07-19): nilai diambil dari
// sheet SETTING LOG_INSPEKSI_PERAWATAN saat migrasi — sheet tidak dibaca lagi saat runtime.
const opsi = (vals: string[]): FieldOption[] => vals.map((v) => ({ value: v, label: v }));
const OPSI_JENIS_PERAWATAN = opsi(['Pembersihan Berkala', 'Pengecekan Rutin', 'Pelumasan', 'Penggantian Komponen', 'Kalibrasi', 'Lainnya']);
const OPSI_KATEGORI_MAINTENANCE = opsi(['Elektrikal dan Elektronik', 'Sanitasi dan Plumbing', 'Sipil dan Bangunan', 'Furniture dan Interior', 'Fasum dan Keamanan']);
const OPSI_PENYEBAB = opsi(['Wear and Tear', 'Human Eror']);
const OPSI_PRIORITAS = opsi(['Tinggi', 'Sedang', 'Rendah', 'Darurat']);
const OPSI_PIC = opsi(['A', 'B', 'C']);
const OPSI_STATUS_MAINTENANCE = opsi(['Selesai', 'Proses', 'Tertunda', 'Menunggu Vendor']);
const OPSI_SUMBER_LAPORAN_KOREKTIF = opsi(['Inspeksi Rutin', 'Laporan Penghuni', 'Laporan Staf', 'Lainnya']);

interface ModuleMeta {
  id: string;
  title: string;
  /** Ikon dirender dari peta lucide di src/components/module-icons.tsx (bukan emoji). */
  ready: boolean; // false = form belum di-build, menu menampilkan "segera"
  fields?: FieldDef[]; // diisi saat modul di-build; handler submit terkait ada di modules/handlers/
  hasPreview?: boolean; // true = sebelum submit, tampilkan preview (hitung via /api/preview/[id]) + minta konfirmasi
  autoFillTrigger?: string[]; // field yg saat berubah & terisi semua, memicu POST /api/autofill/[id] utk isi field lain otomatis
}

export const MODULES: ModuleMeta[] = [
  {
    id: 'penghuni-baru',
    // Form input (atas) untuk booking walk-in/WA; panel di bawahnya meninjau
    // pendaftaran mandiri yang masuk lewat aplikasi Teman Rara.
    title: 'Penghuni Baru & Review',
    ready: true,
    fields: [
      { name: 'tanggalBooking', label: 'Tanggal Booking', type: 'date', required: true, defaultToday: true },
      { name: 'namaPenyewa', label: 'Nama Penyewa', type: 'text', required: true, placeholder: 'Nama lengkap' },
      { name: 'tempatLahir', label: 'Tempat Lahir', type: 'text', required: false },
      { name: 'tanggalLahir', label: 'Tanggal Lahir', type: 'date', native: true, required: false, helpText: 'Wajib sebelum membuat perjanjian sewa.' },
      { name: 'noHp', label: 'No. HP', type: 'text', required: true, placeholder: '081234567890' },
      {
        name: 'kamar',
        label: 'Kamar',
        type: 'select-async',
        required: true,
        master: 'rooms-available',
        masterValue: 'id',
        masterLabel: 'label'
      },
      { name: 'tglMasuk', label: 'Tgl Masuk', type: 'date', required: true },
      {
        name: 'durasiBulan',
        label: 'Durasi (bulan)',
        type: 'select',
        required: true,
        options: [
          { value: '1', label: '1 bulan' },
          { value: '2', label: '2 bulan' },
          { value: '3', label: '3 bulan' },
          { value: '6', label: '6 bulan' },
          { value: '9', label: '9 bulan' },
          { value: '12', label: '12 bulan' }
        ]
      },
      {
        name: 'hargaDisepakati',
        label: 'Harga Disepakati',
        type: 'number',
        required: true,
        helpText: 'Sesuai harga kamar & durasi (lihat label kamar); bisa disesuaikan jika ada nego.'
      },
      {
        name: 'tambahanListrik',
        label: 'Tambahan Listrik / bulan (Rp)',
        type: 'number',
        required: false,
        helpText: 'Untuk barang elektronik yang dibawa penghuni (kulkas, rice cooker, dsb). Kosongkan/0 kalau tidak ada.'
      },
      {
        name: 'barangTambahan',
        label: 'Nama Barang Tambahan',
        type: 'text',
        required: false,
        placeholder: 'mis. kulkas, rice cooker',
        helpText: 'Nama barang elektronik yang dibawa, pisahkan dengan koma. Kosongkan kalau tidak ada.'
      },
      {
        name: 'nopol',
        label: 'Nopol Kendaraan',
        type: 'text',
        required: false,
        placeholder: 'AB 1234 CD',
        helpText: 'Kosongkan kalau penghuni tidak membawa kendaraan. Dipakai untuk menelusuri pemilik motor.'
      },
      { name: 'namaKendaraan', label: 'Nama Kendaraan', type: 'text', required: false, placeholder: 'Contoh: Honda Beat hitam' },
      { name: 'statusBooking', label: 'Status Booking', type: 'select-async', required: true, master: 'status-booking' },
      { name: 'sumberLeads', label: 'Sumber Leads', type: 'select-async', required: true, master: 'sumber-leads' },
      { name: 'catatan', label: 'Catatan', type: 'textarea', required: false },
      {
        name: 'jenisDokumen',
        label: 'Jenis Dokumen Identitas',
        type: 'select',
        required: false,
        options: [
          { value: 'KTP', label: 'KTP' },
          { value: 'SIM', label: 'SIM' },
          { value: 'KK', label: 'KK' }
        ],
        helpText: 'Menentukan penamaan berkas di Drive: (Jenis)-(ID Docs)-(ID Penghuni).'
      },
      {
        name: 'lampiran',
        label: 'Dokumen Identitas',
        type: 'file',
        required: true,
        uploadKind: 'penghuni',
        accept: 'application/pdf,image/jpeg',
        maxSizeMb: 2,
        placeholder: 'Pilih JPG/PDF (maks 2 MB)'
      },
      {
        name: 'lampiranKontrak',
        label: 'Kontrak Sewa',
        type: 'file',
        required: true,
        uploadKind: 'kontrak',
        accept: 'application/pdf,image/jpeg',
        maxSizeMb: 2,
        placeholder: 'Pilih scan kontrak JPG/PDF (maks 2 MB)'
      }
    ]
  },
  {
    id: 'pembayaran-sewa',
    // Form input (atas) mencatat pembayaran & menerbitkan invoice; panel di
    // bawahnya memeriksa bukti bayar yang diunggah penghuni lewat Teman Rara.
    title: 'Pembayaran & Verifikasi',
    ready: true,
    hasPreview: true,
    // Improvement v1.2 §1: begitu Penghuni + Jenis terisi, Periode Awal Sewa diisi otomatis
    // dari MAX(periode_akhir) payment di Turso (tanggal bayar ≠ tanggal awal sewa).
    autoFillTrigger: ['penghuni', 'jenisPembayaran'],
    fields: [
      {
        name: 'jenisPembayaran',
        label: 'Jenis Pembayaran',
        type: 'select',
        required: true,
        options: [
          { value: 'DP', label: 'DP' },
          { value: 'Sewa', label: 'Sewa' }
        ]
      },
      {
        name: 'penghuni',
        label: 'Nama Penghuni',
        type: 'select-async',
        required: true,
        showIf: { field: 'jenisPembayaran', equals: 'Sewa' },
        master: 'tenants',
        masterValue: 'label', // value tetap "KTD-x — Nama" (format baku handler/preview)
        masterLabel: 'nama' // tampilan dropdown cukup nama saja (Improvement v1.1 §5)
      },
      // --- Field khusus DP: calon penghuni belum ada di data penghuni aktif, jadi diisi manual ---
      { name: 'namaDp', label: 'Nama', type: 'text', required: true, showIf: { field: 'jenisPembayaran', equals: 'DP' } },
      {
        name: 'noHpDp',
        label: 'Nomor WhatsApp',
        type: 'text',
        required: true,
        placeholder: '08xxxxxxxxxx',
        showIf: { field: 'jenisPembayaran', equals: 'DP' }
      },
      {
        name: 'emailDp',
        label: 'Email',
        type: 'text',
        required: true,
        placeholder: 'nama@email.com',
        helpText: 'Invoice DP dikirim ke email ini.',
        showIf: { field: 'jenisPembayaran', equals: 'DP' }
      },
      { name: 'kamarDp', label: 'Nomor Kamar', type: 'text', required: true, placeholder: 'mis. 12', showIf: { field: 'jenisPembayaran', equals: 'DP' } },
      {
        name: 'tglMasukDp',
        label: 'Tanggal Masuk',
        type: 'date',
        required: true,
        helpText: 'Bulan & tahun nomor invoice DP diambil dari tanggal ini.',
        showIf: { field: 'jenisPembayaran', equals: 'DP' }
      },
      { name: 'tanggalBayar', label: 'Tanggal Pembayaran', type: 'date', required: true, defaultToday: true },
      // --- Field khusus Sewa (samakan persis dgn Invoice Generator "Sewa") ---
      {
        name: 'jumlahBulan',
        label: 'Lama Sewa',
        type: 'select-async',
        required: true,
        showIf: { field: 'jenisPembayaran', equals: 'Sewa' },
        master: 'invoice-sewa-durasi',
        masterValue: 'id',
        masterLabel: 'label',
        helpText: 'Opsi durasi diambil langsung dari tabel harga Invoice Generator Sewa.'
      },
      {
        name: 'periodeAwalSewa',
        label: 'Periode Awal Sewa',
        type: 'date',
        required: true,
        showIf: { field: 'jenisPembayaran', equals: 'Sewa' },
        helpText:
          'Terisi otomatis dari tanggal habis sewa terakhir di database — BUKAN tanggal pembayaran. Sesuaikan manual kalau perlu.'
      },
      {
        name: 'biayaDendaPerUnit',
        label: 'Biaya Denda / unit',
        type: 'number',
        required: false,
        showIf: { field: 'jenisPembayaran', equals: 'Sewa' },
        helpText: 'Kosongkan/0 jika tidak ada denda.'
      },
      {
        name: 'jumlahDenda',
        label: 'Jumlah Denda',
        type: 'number',
        required: false,
        showIf: { field: 'jenisPembayaran', equals: 'Sewa' }
      },
      // --- Field Pajak/Diskon: dipakai baik Sewa maupun DP (sama di kedua Invoice Generator) ---
      { name: 'pajak', label: 'Pajak (Rp)', type: 'number', required: false, helpText: 'Kosongkan/0 jika tidak ada pajak.' },
      { name: 'diskon', label: 'Diskon (Rp)', type: 'number', required: false, helpText: 'Kosongkan/0 jika tidak ada diskon.' },
      // --- Field internal mini app (bukan bagian Invoice Generator) — buat pencatatan ledger ---
      // Nominal TIDAK lagi input manual — otomatis = Grand Total hasil preview (kriteria harga sheet
      // Invoice Generator), lihat previewPembayaranSewa & submitPembayaranSewa.
      {
        name: 'akunKasBank',
        label: 'Akun Kas/Bank Tujuan',
        type: 'select-async',
        required: true,
        master: 'kaslist',
        masterValue: 'id',
        masterLabel: 'label'
      },
      {
        name: 'lampiran',
        label: 'Bukti Pembayaran (foto)',
        type: 'file',
        required: true,
        uploadKind: 'pembayaran',
        uploadKindFrom: 'jenisPembayaran',
        accept: 'image/png,image/jpeg',
        maxSizeMb: 2,
        placeholder: 'Pilih foto (maks 2 MB)'
      }
    ]
  },
  {
    id: 'checkout',
    title: 'Checkout',
    ready: true,
    autoFillTrigger: ['penghuni', 'tanggalCheckout'],
    fields: [
      { name: 'tanggalCheckout', label: 'Tanggal Checkout', type: 'date', required: true, defaultToday: true },
      {
        name: 'penghuni',
        label: 'Penghuni',
        type: 'select-async',
        required: true,
        master: 'tenants',
        masterValue: 'label',
        masterLabel: 'label',
        helpText: 'Tgl Masuk & Tunggakan di bawah terisi otomatis begitu Penghuni dipilih — cek ulang sebelum kirim.'
      },
      {
        name: 'tglMasuk',
        label: 'Tgl Masuk (penghuni ini)',
        type: 'date',
        required: false,
        helpText: 'Otomatis dari Database Penghuni kalau tersedia. Kosong = belum ada datanya, isi manual.'
      },
      {
        name: 'adaTunggakan',
        label: 'Tunggakan?',
        type: 'select',
        required: true,
        options: [
          { value: 'Tidak', label: 'Tidak' },
          { value: 'Ya', label: 'Ya' }
        ],
        helpText:
          'Otomatis: sewa lewat jatuh tempo lebih dari 7 hari (prorata) ditambah denda pelanggaran belum dibayar. Sesuaikan manual kalau perlu.'
      },
      { name: 'nominalTunggakan', label: 'Nominal Tunggakan (jika Ya)', type: 'number', required: false },
      {
        name: 'pengembalianDeposit',
        label: 'Pengembalian Deposit (Rp)',
        type: 'number',
        required: false,
        helpText: 'Terisi otomatis dari Approval Check-out. Nilai yang tersimpan selalu mengikuti approval, bukan isian di sini.'
      },
      {
        name: 'kondisiKamar',
        label: 'Kondisi Kamar',
        type: 'select',
        required: true,
        options: [
          { value: 'Baik', label: 'Baik' },
          { value: 'Perlu Perbaikan', label: 'Perlu Perbaikan' },
          { value: 'Rusak', label: 'Rusak' }
        ]
      },
      { name: 'catatanKerusakan', label: 'Catatan Kerusakan', type: 'textarea', required: false },
      {
        name: 'lampiran',
        label: 'Foto Kondisi Kamar (kamera)',
        type: 'file',
        required: true,
        uploadKind: 'kondisi-kamar',
        accept: 'image/jpeg',
        kamera: true,
        maxSizeMb: 2,
        placeholder: 'Ambil foto kondisi kamar'
      }
    ]
  },
  {
    id: 'pendapatan-non-sewa',
    title: 'Pencatatan Pendapatan',
    ready: false,
    fields: []
  },
  {
    id: 'pengeluaran',
    title: 'Pencatatan Pengeluaran',
    ready: false,
    fields: []
  },
  {
    id: 'aktivitas-finansial',
    title: 'Aktivitas Finansial',
    ready: true,
    fields: [
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, defaultToday: true },
      {
        name: 'jenisAktivitas',
        label: 'Jenis Aktivitas',
        type: 'select',
        required: true,
        options: [
          { value: 'Pengeluaran', label: 'Pengeluaran' },
          { value: 'Pemasukan', label: 'Pemasukan' }
        ]
      },
      // === Fields Pengeluaran ===
      {
        name: 'tipeAkun',
        label: 'Tipe Akun',
        type: 'select',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' },
        options: [
          { value: 'Aset', label: 'Aset' },
          { value: 'Kontra Aset', label: 'Kontra Aset' },
          { value: 'Liabilitas', label: 'Liabilitas' },
          { value: 'Ekuitas', label: 'Ekuitas' },
          { value: 'Kontra Ekuitas', label: 'Kontra Ekuitas' },
          { value: 'Pendapatan', label: 'Pendapatan' },
          { value: 'Beban', label: 'Beban' }
        ],
        helpText: 'Penyusutan aset tidak dicatat di sini: dihitung dan diposting otomatis dari menu Aset Tetap.'
      },
      {
        name: 'akunTujuan',
        label: 'COA Tujuan (Akun Debit)',
        type: 'select-async',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' },
        master: 'accounts',
        masterValue: 'nama',
        masterLabel: 'label',
        dependsOn: 'tipeAkun',
        filterBy: 'tipe',
        helpText: 'DEBIT: Aset & Beban BERTAMBAH; Liabilitas, Ekuitas & Pendapatan BERKURANG. Contoh: bayar listrik → pilih akun Beban Listrik (beban bertambah).'
      },
      {
        name: 'akunSumber',
        label: 'COA Sumber (Akun Kredit)',
        type: 'select-async',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' },
        master: 'sumber-dana',
        masterValue: 'id',
        masterLabel: 'label',
        dependsOn: 'tipeAkun',
        filterBy: 'tipe',
        helpText: 'KREDIT: Aset & Beban BERKURANG; Liabilitas, Ekuitas & Pendapatan BERTAMBAH. Contoh: dibayar dari Kas/Bank → saldo kas berkurang.'
      },
      { name: 'nominal', label: 'Nominal (Rp)', type: 'number', required: true, showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' } },
      { name: 'keterangan', label: 'Keterangan', type: 'text', required: true, showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' }, placeholder: 'Contoh: Beli galon - Toko Sumber Rejeki' },
      {
        name: 'kategori',
        label: 'Kategori',
        type: 'select',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' },
        options: [
          { value: 'Operasional', label: 'Operasional' },
          { value: 'Non-operasional', label: 'Non-operasional' }
        ]
      },
      {
        name: 'bebanDimuka',
        label: 'Beban dimuka',
        type: 'checkbox',
        required: false,
        showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' },
        placeholder: 'Ya, dibayar di muka untuk beberapa bulan',
        helpText: 'Pilih akun tujuan bertipe Beban. Nominal dicatat dulu sebagai aset (Beban Dibayar Dimuka), lalu dibebankan per bulan.'
      },
      {
        name: 'jumlahBulanAmortisasi',
        label: 'Jumlah Bulan Amortisasi',
        type: 'number',
        required: false,
        showIf: { field: 'bebanDimuka', equals: 'ya' },
        placeholder: 'Contoh: 12',
        helpText: 'Maksimal 240 bulan. Dibebankan sama rata tiap bulan mulai bulan pembayaran, bertanggal akhir bulan.'
      },
      {
        name: 'divisi',
        label: 'Divisi Pengguna',
        type: 'select',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' },
        options: [
          { value: 'Admin', label: 'Admin' },
          { value: 'Cleaning', label: 'Cleaning' },
          { value: 'Finance', label: 'Finance' },
          { value: 'Inspeksi', label: 'Inspeksi' },
          { value: 'Maintenance', label: 'Maintenance' },
          { value: 'Marketing', label: 'Marketing' },
          { value: 'Sales', label: 'Sales' },
          { value: 'Operasional', label: 'Operasional (biaya umum)' }
        ],
        helpText: 'Dipakai untuk penomoran nota: YYMM-Divisi-urutan. Pilih "Operasional" untuk biaya umum yang dibayar tim Operasional (internet, listrik, langganan).'
      },
      {
        name: 'lampiranPengeluaran',
        label: 'Nota/Bukti (foto)',
        type: 'file',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pengeluaran' },
        uploadKind: 'nota',
        accept: 'image/png,image/jpeg',
        maxSizeMb: 2,
        placeholder: 'Pilih foto (maks 2 MB)'
      },
      // === Fields Pemasukan ===
      {
        name: 'namaTransaksi',
        label: 'Nama Transaksi',
        type: 'text',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pemasukan' },
        placeholder: 'Contoh: Biaya laundry, Titipan parkir, Jual aset'
      },
      {
        name: 'jumlah',
        label: 'Jumlah Nominal (Rp)',
        type: 'number',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pemasukan' }
      },
      {
        name: 'akunTujuanPemasukan',
        label: 'COA Tujuan (Kas/Bank yang Menerima)',
        type: 'select-async',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pemasukan' },
        master: 'kaslist',
        masterValue: 'id',
        masterLabel: 'label',
        helpText: 'DEBIT: saldo Kas/Bank BERTAMBAH karena menerima dana.'
      },
      {
        name: 'akunPendapatan',
        label: 'Akun Pendapatan (Kredit)',
        type: 'select-async',
        required: true,
        showIf: { field: 'jenisAktivitas', equals: 'Pemasukan' },
        master: 'akun-pendapatan',
        masterValue: 'id',
        masterLabel: 'label',
        helpText: 'KREDIT: Pendapatan BERTAMBAH. Dicatat ke jurnal sehingga masuk Laba Rugi, Arus Kas, dan dashboard.'
      },
      {
        name: 'keteranganPemasukan',
        label: 'Keterangan',
        type: 'textarea',
        required: false,
        showIf: { field: 'jenisAktivitas', equals: 'Pemasukan' }
      }
    ]
  },
  {
    id: 'feedback',
    // Judul mencerminkan dua fungsi di halaman ini: form input feedback lisan
    // (atas) + panel menanggapi pengaduan dari aplikasi Teman Rara (bawah).
    title: 'Feedback & Pengaduan',
    ready: true,
    // Semua jenis (Komplain, Saran, Kritik) masuk tenant_complain, dibedakan kolom tipe.
    // Kolom category punya CHECK constraint, makanya pilihan kategori tetap (lihat kategori-pengaduan.ts).
    fields: [
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, defaultToday: true },
      {
        name: 'sumber',
        label: 'Sumber',
        type: 'select-async',
        required: true,
        master: 'tenants',
        masterValue: 'label',
        masterLabel: 'label'
      },
      {
        name: 'kategoriFeedback',
        label: 'Kategori Feedback',
        type: 'select-async',
        required: true,
        master: 'setting:LOGBOOK_FEEDBACK:SETTING:Kategori',
        helpText: 'Komplain, Saran, dan Kritik tersimpan di daftar Pengaduan Penghuni, dibedakan menurut jenisnya.'
      },
      // Nilai showIf 'Komplain'/'Saran'/'Kritik' harus sama dengan Settings LOGBOOK_FEEDBACK kolom Kategori.
      {
        name: 'kelompok',
        label: 'Kelompok',
        type: 'select',
        required: true,
        options: opsi([...KELOMPOK]),
        showIf: { field: 'kategoriFeedback', equals: 'Komplain' }
      },
      {
        name: 'subKamar',
        label: 'Terkait',
        type: 'select',
        required: true,
        options: opsi([...SUBKATEGORI['Fasilitas Kamar']]),
        showIf: { field: 'kelompok', equals: 'Fasilitas Kamar' }
      },
      {
        name: 'subUmum',
        label: 'Terkait',
        type: 'select',
        required: true,
        options: opsi([...SUBKATEGORI['Fasilitas Umum']]),
        showIf: { field: 'kelompok', equals: 'Fasilitas Umum' }
      },
      {
        name: 'kategoriTerkait',
        label: 'Terkait',
        type: 'select',
        required: true,
        // value = CHECK(category) di tabel feedback & tenant_complain
        options: KATEGORI_PENGADUAN.map((v) => ({ value: v, label: LABEL_KATEGORI[v] })),
        showIf: { field: 'kategoriFeedback', equals: ['Saran', 'Kritik'] }
      },
      // Urutan wajib: field acuan harus di atas turunannya (lihat resetTersembunyi).
      ...(
        [
          ['lainnyaKamar', 'subKamar'],
          ['lainnyaUmum', 'subUmum'],
          ['lainnyaMasukan', 'kategoriTerkait']
        ] as const
      ).map(([name, acuan]): FieldDef => ({
        name,
        label: 'Sebutkan kategori lainnya',
        type: 'text',
        required: true,
        placeholder: '3-100 karakter',
        showIf: { field: acuan, equals: 'Lainnya' }
      })),
      { name: 'isi', label: 'Isi', type: 'textarea', required: true },
      { name: 'status', label: 'Status', type: 'select-async', required: true, master: 'setting:LOGBOOK_FEEDBACK:SETTING:Status' }
    ]
  },
  {
    id: 'survey',
    title: 'Log Survey',
    ready: true,
    fields: [
      { name: 'tanggalSurvey', label: 'Tanggal Survey', type: 'date', required: true, defaultToday: true },
      { name: 'namaCalon', label: 'Nama Calon Penyewa', type: 'text', required: true },
      { name: 'noHp', label: 'No. HP', type: 'text', required: true, placeholder: '081234567890' },
      { name: 'dariMana', label: 'Dari Mana', type: 'select-async', required: true, master: 'setting:LOG_SALES:SETTING:Dari Mana' },
      {
        name: 'kamarDitinjau',
        label: 'Kamar Ditinjau',
        type: 'text',
        required: true,
        placeholder: '3, 5',
        helpText: 'Pisahkan dengan koma jika lebih dari satu kamar.'
      },
      { name: 'jamSurvey', label: 'Jam Survey', type: 'time', required: true },
      { name: 'durasiMnt', label: 'Durasi (menit)', type: 'number', required: false },
      { name: 'feedback', label: 'Feedback/Kesan', type: 'textarea', required: false },
      { name: 'keberatan', label: 'Keberatan/Kendala', type: 'textarea', required: false },
      { name: 'hasilSurvey', label: 'Hasil Survey', type: 'select-async', required: true, master: 'setting:LOG_SALES:SETTING:Hasil Survey' },
      {
        name: 'tindakLanjut',
        label: 'Tindak Lanjut',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_SALES:SETTING:Tindak Lanjut'
      },
      { name: 'pic', label: 'PIC', type: 'select-async', required: true, master: 'setting:LOG_SALES:SETTING:PIC' },
      { name: 'tanggalFu', label: 'Tanggal Follow-up', type: 'date', required: false }
    ]
  },
  {
    id: 'leads',
    title: 'Log Leads Harian',
    ready: true,
    fields: [
      {
        name: 'masukPada',
        label: 'Waktu Lead Masuk',
        type: 'datetime',
        required: true,
        defaultNow: true,
        helpText: 'Isi dengan waktu lead BENAR-BENAR masuk (bukan waktu mencatat). Dipakai menghitung respons leads pertama.'
      },
      {
        name: 'chatPertamaPada',
        label: 'Waktu Chat Pertama Dikirim',
        type: 'datetime',
        required: false,
        helpText: 'Kosongkan kalau belum dibalas; isi lewat Edit setelah chat pertama dikirim.'
      },
      { name: 'namaLeads', label: 'Nama Leads', type: 'text', required: true, placeholder: 'Nama calon penyewa' },
      { name: 'noHp', label: 'No. HP / WA', type: 'text', required: true, placeholder: '081234567890' },
      {
        name: 'sumberLeads',
        label: 'Sumber Leads',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_MARKETING:SETTING:Kanal Leads'
      },
      { name: 'platform', label: 'Platform', type: 'text', required: false, placeholder: 'Story IG, Teman penghuni, dll' },
      {
        name: 'jenisKamarDicari',
        label: 'Jenis Kamar Dicari',
        type: 'text',
        required: false,
        placeholder: 'Classic, Comfy',
        helpText: 'Pisahkan dengan koma jika lebih dari satu. Kategori: Eco/Classic/Comfy/Lantai 1/Lantai 2.'
      },
      { name: 'budget', label: 'Budget (Rp)', type: 'number', required: false },
      { name: 'checkinRencana', label: 'Check-in Rencana', type: 'date', required: false },
      {
        name: 'statusLeads',
        label: 'Status Leads',
        type: 'select',
        required: true,
        options: [
          { value: 'Baru', label: 'Baru' },
          { value: 'Follow-up', label: 'Follow-up' },
          { value: 'Survey', label: 'Survey' },
          { value: 'Negosiasi', label: 'Negosiasi' },
          { value: 'Booking', label: 'Booking' },
          { value: 'Tidak Jadi', label: 'Tidak Jadi' },
          { value: 'Tidak Respons', label: 'Tidak Respons' }
        ]
      },
      { name: 'tindakLanjut', label: 'Tindak Lanjut', type: 'textarea', required: false },
      { name: 'picCs', label: 'PIC / CS', type: 'text', required: false, placeholder: 'Admin' },
      { name: 'waktuFollowUp', label: 'Waktu Follow-up', type: 'date', required: false }
    ]
  },
  {
    id: 'konten',
    title: 'Log Konten',
    ready: true,
    fields: [
      { name: 'tanggalPost', label: 'Tanggal Post', type: 'date', required: true, defaultToday: true },
      { name: 'platform', label: 'Platform', type: 'select-async', required: true, master: 'setting:LOG_MARKETING:SETTING:Platform' },
      {
        name: 'jenisKonten',
        label: 'Tipe Konten',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_MARKETING:SETTING:Jenis Konten'
      },
      { name: 'judulCaption', label: 'Judul/Caption (singkat)', type: 'text', required: true },
      {
        name: 'visual',
        label: 'Visual',
        type: 'text',
        required: false,
        placeholder: 'Foto K-03, Video tour K-04',
        helpText: 'Nama/referensi file visual — upload file belum didukung.'
      },
      { name: 'linkPost', label: 'Link Post', type: 'text', required: false },
      { name: 'jamTayang', label: 'Jam Tayang', type: 'time', required: false },
      {
        name: 'status',
        label: 'Status',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_MARKETING:SETTING:Status Konten'
      },
      { name: 'likes', label: 'Likes', type: 'number', required: false, helpText: 'Diisi belakangan setelah konten tayang.' },
      { name: 'komentar', label: 'Komentar', type: 'number', required: false },
      { name: 'shareSaves', label: 'Share/Saves', type: 'number', required: false },
      { name: 'reach', label: 'Reach', type: 'number', required: false },
      { name: 'biayaProduksi', label: 'Biaya Produksi (Rp)', type: 'number', required: false, helpText: 'Biaya membuat konten (fotografer, editor, properti). Dipakai menghitung CAC.' },
      { name: 'catatan', label: 'Catatan', type: 'textarea', required: false }
    ]
  },
  {
    id: 'promosi',
    title: 'Log Promosi',
    ready: true,
    fields: [
      { name: 'tanggalMulai', label: 'Tanggal Mulai', type: 'date', required: true, defaultToday: true },
      { name: 'tanggalSelesai', label: 'Tanggal Selesai', type: 'date', required: false },
      { name: 'namaPromosi', label: 'Nama Promosi', type: 'text', required: true },
      {
        name: 'platform',
        label: 'Platform',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_MARKETING:SETTING:Kanal Promosi'
      },
      {
        name: 'tipePromosi',
        label: 'Tipe Promosi',
        type: 'text',
        required: false,
        placeholder: 'Iklan Berbayar, Diskon Harga, Cashback'
      },
      { name: 'budget', label: 'Budget (Rp)', type: 'number', required: false },
      { name: 'spendAktual', label: 'Spend Aktual (Rp)', type: 'number', required: false, helpText: 'Diisi belakangan seiring promo berjalan.' },
      { name: 'target', label: 'Target (Leads)', type: 'number', required: false },
      { name: 'leadsAktual', label: 'Leads Aktual', type: 'number', required: false },
      { name: 'bookingDariPromo', label: 'Booking dari Promo', type: 'number', required: false },
      {
        name: 'status',
        label: 'Status',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_MARKETING:SETTING:Status Promosi'
      }
    ]
  },
  {
    id: 'perawatan-preventif',
    title: 'Perawatan Preventif',
    ready: true,
    fields: [
      { name: 'tanggalJadwal', label: 'Tanggal Jadwal', type: 'date', required: true, defaultToday: true },
      {
        name: 'fasilitasItem',
        label: 'Fasilitas/Item',
        type: 'select-async',
        required: true,
        master: 'kri-fasilitas',
        helpText: 'Daftar fasilitas dikelola Owner di Pengaturan > Aturan KRI.'
      },
      {
        name: 'jenisPerawatan',
        label: 'Jenis Perawatan',
        type: 'select',
        required: true,
        options: OPSI_JENIS_PERAWATAN
      },
      {
        name: 'kategori',
        label: 'Kategori',
        type: 'select',
        required: true,
        options: OPSI_KATEGORI_MAINTENANCE
      },
      {
        name: 'penyebab',
        label: 'Penyebab',
        type: 'select',
        required: false,
        options: OPSI_PENYEBAB
      },
      { name: 'deskripsi', label: 'Deskripsi Pekerjaan', type: 'textarea', required: true },
      {
        name: 'prioritas',
        label: 'Prioritas',
        type: 'select',
        required: true,
        options: OPSI_PRIORITAS
      },
      {
        name: 'pelaksana',
        label: 'Pelaksana',
        type: 'select',
        required: true,
        options: OPSI_PIC
      },
      { name: 'vendor', label: 'Vendor', type: 'text', required: false },
      { name: 'biaya', label: 'Biaya (Rp)', type: 'number', required: false },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        required: true,
        options: OPSI_STATUS_MAINTENANCE
      },
      {
        name: 'tanggalSelesai',
        label: 'Tanggal Selesai',
        type: 'date',
        required: true,
        defaultToday: true,
        showIf: { field: 'status', equals: 'Selesai' }
      },
      { name: 'catatan', label: 'Catatan/Dokumentasi', type: 'textarea', required: false },
      {
        name: 'lampiran',
        label: 'Foto Pekerjaan (kamera)',
        type: 'file',
        required: true,
        uploadKind: 'maintenance',
        accept: 'image/jpeg',
        kamera: true,
        maxSizeMb: 2,
        placeholder: 'Ambil foto pekerjaan'
      }
    ]
  },
  {
    id: 'perbaikan-korektif',
    title: 'Perbaikan Korektif',
    ready: true,
    fields: [
      { name: 'tanggalKerusakan', label: 'Tanggal Kerusakan', type: 'date', required: true, defaultToday: true },
      {
        name: 'laporPada',
        label: 'Waktu Laporan Masuk',
        type: 'datetime',
        required: true,
        defaultNow: true,
        helpText: 'Awal hitungan response time.'
      },
      {
        name: 'ditindakPada',
        label: 'Waktu Mulai Ditindak',
        type: 'datetime',
        required: false,
        helpText: 'Akhir hitungan response time. Terisi otomatis saat status diubah ke Proses; bisa diisi manual.'
      },
      { name: 'tanggalSelesai', label: 'Tanggal Selesai', type: 'date', required: false },
      {
        name: 'sumberLaporan',
        label: 'Sumber Laporan',
        type: 'select',
        required: true,
        options: OPSI_SUMBER_LAPORAN_KOREKTIF
      },
      { name: 'lokasiItem', label: 'Lokasi/Item Rusak', type: 'text', required: true },
      {
        name: 'kategori',
        label: 'Kategori',
        type: 'select',
        required: true,
        options: OPSI_KATEGORI_MAINTENANCE
      },
      {
        name: 'penyebab',
        label: 'Penyebab',
        type: 'select',
        required: false,
        options: OPSI_PENYEBAB
      },
      { name: 'deskripsi', label: 'Deskripsi Kerusakan', type: 'textarea', required: true },
      {
        name: 'prioritas',
        label: 'Prioritas',
        type: 'select',
        required: true,
        options: OPSI_PRIORITAS
      },
      {
        name: 'pelaksana',
        label: 'Pelaksana',
        type: 'select',
        required: false,
        options: OPSI_PIC
      },
      { name: 'vendor', label: 'Vendor', type: 'text', required: false },
      { name: 'biaya', label: 'Biaya (Rp)', type: 'number', required: false },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        required: true,
        options: OPSI_STATUS_MAINTENANCE
      },
      { name: 'catatan', label: 'Catatan/Dokumentasi', type: 'textarea', required: false },
      {
        name: 'lampiran',
        label: 'Foto Pekerjaan (kamera)',
        type: 'file',
        required: true,
        uploadKind: 'maintenance',
        accept: 'image/jpeg',
        kamera: true,
        maxSizeMb: 2,
        placeholder: 'Ambil foto pekerjaan'
      }
    ]
  },
  {
    id: 'pemakaian-stok-maintenance',
    title: 'Pemakaian Stok — Maintenance',
    ready: true,
    fields: [
      {
        name: 'material',
        label: 'Bahan',
        type: 'select-async',
        required: true,
        master: 'inventory-materials:Fasilitas Umum',
        // Tanpa ini label dropdown jatuh ke masterValue ('id') — yang tampil
        // angka, bukan nama bahan (lihat DynamicForm: lKey = masterLabel || vKey).
        masterLabel: 'label',
        helpText: 'Daftar & sisa stok live dari DB Inventory Stock'
      },
      { name: 'jumlah', label: 'Jumlah Dipakai', type: 'number', required: true, placeholder: 'mis. 2' },
      { name: 'catatan', label: 'Catatan (lokasi/keperluan)', type: 'textarea', required: false, placeholder: 'mis. ganti keran kamar 12' }
    ]
  },
  {
    id: 'pemakaian-stok-cleaning',
    title: 'Pemakaian Stok — Cleaning',
    ready: true,
    fields: [
      {
        name: 'material',
        label: 'Bahan',
        type: 'select-async',
        required: true,
        master: 'inventory-materials:Kebersihan',
        // Tanpa ini label dropdown jatuh ke masterValue ('id') — yang tampil
        // angka, bukan nama bahan (lihat DynamicForm: lKey = masterLabel || vKey).
        masterLabel: 'label',
        helpText: 'Daftar & sisa stok live dari DB Inventory Stock'
      },
      { name: 'jumlah', label: 'Jumlah Dipakai', type: 'number', required: true, placeholder: 'mis. 1' },
      { name: 'catatan', label: 'Catatan (lokasi/keperluan)', type: 'textarea', required: false, placeholder: 'mis. pel lantai 2' }
    ]
  },
  {
    id: 'inspeksi-kebersihan',
    title: 'Inspeksi Kebersihan',
    ready: true,
    fields: [
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, defaultToday: true },
      { name: 'area', label: 'Area', type: 'select-async', required: true, master: 'setting:LOGBOOK_INSPEKSI_KEBERSIHAN:SETTING:Area' },
      {
        name: 'hasilKondisi',
        label: 'Hasil/Kondisi',
        type: 'select-async',
        required: true,
        master: 'setting:LOGBOOK_INSPEKSI_KEBERSIHAN:SETTING:Hasil'
      },
      { name: 'temuan', label: 'Temuan', type: 'textarea', required: false },
      { name: 'tindakLanjut', label: 'Tindak Lanjut', type: 'textarea', required: false },
      {
        name: 'petugas',
        label: 'Petugas',
        type: 'select-async',
        required: true,
        master: 'setting:LOGBOOK_INSPEKSI_KEBERSIHAN:SETTING:Petugas'
      },
      {
        name: 'lampiran',
        label: 'Foto Inspeksi (kamera)',
        type: 'file',
        required: true,
        uploadKind: 'maintenance',
        accept: 'image/jpeg',
        kamera: true,
        maxSizeMb: 2,
        placeholder: 'Ambil foto inspeksi'
      }
    ]
  },
  {
    id: 'pelanggaran-peraturan',
    title: 'Pelanggaran Peraturan',
    ready: true,
    // Halaman modul ini menampilkan PelanggaranPanel (alur berpoin), bukan form generik.
    fields: []
  },
  {
    id: 'kecelakaan-kerja',
    title: 'Kecelakaan Kerja',
    ready: true,
    fields: [
      { name: 'tanggal', label: 'Tanggal Kejadian', type: 'date', required: true, defaultToday: true },
      { name: 'lokasi', label: 'Lokasi', type: 'text', required: true, placeholder: 'Contoh: Dapur lantai 1' },
      { name: 'petugas', label: 'Petugas', type: 'text', required: true, placeholder: 'Nama petugas yang terlibat' },
      { name: 'kronologi', label: 'Kronologi', type: 'textarea', required: true },
      { name: 'tindakan', label: 'Tindakan', type: 'textarea', required: false, placeholder: 'Penanganan yang dilakukan' }
    ]
  },
  {
    id: 'kamar-siap',
    title: 'Kamar Siap Sewa',
    ready: true,
    fields: [
      {
        name: 'checkout',
        label: 'Kamar yang baru checkout',
        type: 'select-async',
        required: true,
        master: 'checkout-belum-siap',
        masterValue: 'id',
        masterLabel: 'label',
        helpText: 'Hanya checkout yang belum ditandai siap.'
      },
      { name: 'kamarSiapPada', label: 'Waktu Kamar Siap', type: 'datetime', required: true, defaultNow: true }
    ]
  },
  {
    id: 'daily-task',
    title: 'Tugas Harian', // istilah Indonesia (Improvement v1.1 §8); id tetap 'daily-task' (URL/roles/handler)
    ready: true,
    // Format mengikuti tabel Turso daily_tasks (Mini App Improvement §1):
    // Tanggal, Task, PIC, Divisi, Deadline, Status — push ke database Turso.
    fields: [
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, defaultToday: true },
      { name: 'task', label: 'Tugas', type: 'text', required: true, placeholder: 'Contoh: Follow-up leads WA' },
      { name: 'pic', label: 'PIC', type: 'text', required: true, placeholder: 'Nama petugas' },
      {
        name: 'divisi',
        label: 'Divisi',
        type: 'select',
        required: true,
        options: [
          { value: 'Admin', label: 'Admin' },
          { value: 'Cleaning', label: 'Cleaning' },
          { value: 'Finance', label: 'Finance' },
          { value: 'Inspeksi', label: 'Inspeksi' },
          { value: 'Maintenance', label: 'Maintenance' },
          { value: 'Marketing', label: 'Marketing' },
          { value: 'Sales', label: 'Sales' }
        ]
      },
      { name: 'deadline', label: 'Deadline', type: 'date', required: true },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        required: true,
        options: [
          { value: 'Pending', label: 'Pending' },
          { value: 'In Progress', label: 'In Progress' },
          { value: 'Complete', label: 'Complete' }
        ]
      }
    ]
  },
  {
    id: 'inspeksi-fasilitas',
    title: 'Inspeksi Fasilitas',
    ready: true,
    fields: [
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, defaultToday: true },
      {
        name: 'areaFasilitas',
        label: 'Area/Fasilitas',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_INSPEKSI_PERAWATAN:SETTING:Area'
      },
      { name: 'kondisiDitemukan', label: 'Kondisi Ditemukan', type: 'textarea', required: true },
      {
        name: 'kategori',
        label: 'Kategori',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_INSPEKSI_PERAWATAN:SETTING:Kategori Inspeksi'
      },
      {
        name: 'tindakLanjutPerlu',
        label: 'Tindak Lanjut Diperlukan?',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_INSPEKSI_PERAWATAN:SETTING:Tindak Lanjut'
      },
      {
        name: 'petugas',
        label: 'Petugas Inspeksi',
        type: 'select-async',
        required: true,
        master: 'setting:LOG_INSPEKSI_PERAWATAN:SETTING:PIC'
      },
      { name: 'catatan', label: 'Catatan', type: 'textarea', required: false },
      {
        name: 'lampiran',
        label: 'Foto Inspeksi (kamera)',
        type: 'file',
        required: true,
        uploadKind: 'maintenance',
        accept: 'image/jpeg',
        kamera: true,
        maxSizeMb: 2,
        placeholder: 'Ambil foto inspeksi'
      }
    ]
  },
  {
    id: 'kegiatan-cleaning',
    title: 'Kegiatan Harian Cleaning',
    ready: true,
    // Satu entri per hari: banyak foto, tiap foto bertanda jenis kegiatan. Foto hanya dari kamera.
    fields: [
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, defaultToday: true },
      {
        name: 'fotoKegiatan',
        label: 'Foto Kegiatan (kamera)',
        type: 'foto-kegiatan',
        required: true,
        uploadKind: 'cleaning',
        options: opsi([...JENIS_KEGIATAN]),
        maxFoto: MAKS_FOTO
      },
      { name: 'catatan', label: 'Catatan', type: 'textarea', required: false }
    ]
  },
  {
    id: 'tambah-vendor',
    title: 'Tambah Vendor',
    ready: true,
    fields: [
      { name: 'nama_vendor', label: 'Nama Vendor', type: 'text', required: true, placeholder: 'Nama lengkap vendor/toko' },
      {
        name: 'kategori',
        label: 'Kategori',
        type: 'select',
        required: true,
        options: [
          { value: 'Elektrikal dan Elektronik', label: 'Elektrikal dan Elektronik' },
          { value: 'Sanitasi dan Plumbing', label: 'Sanitasi dan Plumbing' },
          { value: 'Sipil dan Bangunan', label: 'Sipil dan Bangunan' },
          { value: 'Furniture dan Interior', label: 'Furniture dan Interior' },
          { value: 'Fasum dan Keamanan', label: 'Fasum dan Keamanan' },
          { value: 'Lainnya', label: 'Lainnya' }
        ]
      },
      { name: 'nomor_telp', label: 'Nomor Telepon', type: 'text', required: true, placeholder: '08xxxxxxxxxx' },
      { name: 'hasil', label: 'Catatan / Penilaian', type: 'textarea', required: false, placeholder: 'Kualitas kerja, harga, pengalaman, dsb.' }
    ]
  },
  {
    id: 'tambah-waiting-list',
    title: 'Tambah Waiting List',
    ready: true,
    fields: [
      { name: 'nama', label: 'Nama', type: 'text', required: true, placeholder: 'Nama lengkap calon penghuni' },
      { name: 'nomor_whatsapp', label: 'Nomor WhatsApp', type: 'text', required: true, placeholder: '08xxxxxxxxxx' },
      { name: 'tipe', label: 'Tipe Kamar Diminati', type: 'text', required: false, placeholder: 'Contoh: kamar AC, standard' },
      { name: 'rencana_tanggal', label: 'Rencana Tanggal Masuk', type: 'date', required: false },
      { name: 'budget_max', label: 'Budget Maksimal (Rp)', type: 'number', required: false },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        required: true,
        options: [
          { value: 'Menunggu', label: 'Menunggu' },
          { value: 'Dihubungi', label: 'Dihubungi' },
          { value: 'Closed', label: 'Closed' }
        ]
      },
      { name: 'keterangan', label: 'Keterangan', type: 'textarea', required: false }
    ]
  },
  // Modul "Upload Dokumen" dihapus (Improvement v1.1 §4) — tabel Turso `dokumen` tetap
  // dipakai sebagai tempat metadata lampiran modul-modul lain (lihat helpers saveLampiran).
  ...makeWorkOrderModules()
];

/**
 * Modul Input Work Order divisi Inspeksi & Cleaning (Mini App Improvement §2).
 * Data masuk tabel Turso work_orders → muncul di joblist divisi tujuan.
 * Bukti foto diunggah ke Drive via /api/upload (value = URL Drive).
 */
function makeWorkOrderModules(): ModuleMeta[] {
  // Kategori work order = jenis pekerjaan (bukan kategori teknis perawatan yang dipakai untuk pelaporan).
  const TUJUAN_SEMUA = ['Admin', 'Finance', 'Owner', 'Cleaning', 'Maintenance', 'Inspeksi', 'Sales', 'Marketing'];
  const KATEGORI = ['Pekerjaan', 'Dokumen', 'Keuangan', 'Laporan'].map((v) => ({ value: v, label: v }));
  const PRIORITAS = ['Tinggi', 'Sedang', 'Rendah', 'Darurat'].map((v) => ({ value: v, label: v }));

  const fieldsFor = (tujuan: string[]): FieldDef[] => [
    { name: 'tanggalInput', label: 'Tanggal Input', type: 'date', required: true, defaultToday: true },
    { name: 'petugas', label: 'Petugas', type: 'text', required: true, placeholder: 'Nama petugas pelapor' },
    { name: 'lokasiItem', label: 'Lokasi/Item', type: 'text', required: true, placeholder: 'Contoh: Kamar 3 — AC' },
    {
      name: 'kamar',
      label: 'Kamar (opsional)',
      type: 'select-async',
      required: false,
      master: 'rooms',
      masterValue: 'id',
      masterLabel: 'labelSingkat',
      helpText: 'Isi bila pekerjaan menyangkut satu kamar. Untuk tujuan Maintenance, kamar berstatus Maintenance sampai work order Complete. Kosongkan untuk area umum.'
    },
    { name: 'kategori', label: 'Kategori', type: 'select', required: true, options: KATEGORI },
    { name: 'deskripsi', label: 'Deskripsi', type: 'textarea', required: true },
    { name: 'prioritas', label: 'Prioritas', type: 'select', required: true, options: PRIORITAS },
    {
      name: 'tujuanDivisi',
      label: 'Tujuan Divisi',
      type: 'select',
      required: true,
      options: tujuan.map((v) => ({ value: v, label: v })),
      helpText: 'Tujuan divisi permohonan work order.'
    },
    { name: 'targetDeadline', label: 'Target Deadline', type: 'date', required: true },
    { name: 'catatan', label: 'Catatan', type: 'textarea', required: false },
    {
      name: 'buktiFoto',
      label: 'Bukti Foto (kamera)',
      type: 'file',
      required: true,
      uploadKind: 'work-order',
      accept: 'image/jpeg',
      kamera: true,
      maxSizeMb: 2,
      placeholder: 'Ambil foto bukti'
    }
  ];

  /** Form work order berlampiran dokumen (Admin/Finance dan Owner): tanpa kamar, kategori administratif. */
  const fieldsDokumen = (tujuan: string[], kategori: string[]): FieldDef[] =>
    fieldsFor(tujuan)
      .filter((f) => f.name !== 'kamar')
      .map((f): FieldDef => {
        if (f.name === 'lokasiItem') return { ...f, label: 'Perihal', placeholder: 'Contoh: Kuitansi listrik November' };
        if (f.name === 'kategori') return { ...f, options: kategori.map((v) => ({ value: v, label: v })) };
        if (f.name === 'buktiFoto') return { ...f, label: 'Lampiran Dokumen', kamera: false, uploadKind: 'work-order-dokumen', accept: 'application/pdf,image/jpeg', placeholder: 'Unggah dokumen (JPG/PDF)' };
        return f;
      });

  return [
    {
      id: 'wo-admin',
      title: 'Input Work Order untuk Divisi Lain',
      ready: true,
      fields: fieldsDokumen(TUJUAN_SEMUA, ['Pekerjaan', 'Dokumen', 'Keuangan', 'Laporan'])
    },
    {
      id: 'wo-owner',
      title: 'Input Work Order Owner',
      ready: true,
      fields: fieldsDokumen(['Admin', 'Finance', 'Cleaning', 'Maintenance', 'Inspeksi', 'Sales', 'Marketing'], ['Persetujuan', 'Dokumen', 'Keuangan'])
    },
    { id: 'wo-inspeksi', title: 'Input Work Order', ready: true, fields: fieldsFor(TUJUAN_SEMUA) },
    { id: 'wo-cleaning', title: 'Input Work Order', ready: true, fields: fieldsFor(TUJUAN_SEMUA) },
    {
      id: 'pengajuan-owner',
      title: 'Pengajuan ke Owner',
      ready: true,
      fields: fieldsFor([])
        .filter((f) => f.name !== 'kamar' && f.name !== 'tujuanDivisi')
        .map((f): FieldDef => {
          if (f.name === 'petugas') return { ...f, label: 'Nama Pengaju', placeholder: 'Nama Anda' };
          if (f.name === 'lokasiItem') return { ...f, label: 'Perihal', placeholder: 'Contoh: Beli alat pel baru' };
          if (f.name === 'kategori') return { ...f, options: ['Keuangan', 'Dokumen', 'Laporan'].map((v) => ({ value: v, label: v })) };
          if (f.name === 'buktiFoto') return { ...f, label: 'Lampiran Dokumen', kamera: false, uploadKind: 'pengajuan', accept: 'application/pdf,image/jpeg', placeholder: 'Unggah dokumen (JPG/PDF)' };
          return f;
        })
    }
  ];
}
