/* Daftar tabel dan kolom operasional yang BOLEH dibaca ETL. Dicek tiap refresh (kontrak.ts);
   bila skema berubah, ETL berhenti dan mencatat ke dq_check, bukan memuat data yang salah. */
export const KONTRAK: Record<string, string[]> = {
  kamar: ['no_kamar', 'tipe_kamar', 'luas_m2', 'fasilitas', 'harga_bulan', 'harga_2bulan', 'harga_3bulan', 'harga_6bulan', 'harga_9bulan', 'harga_tahun'],
  occupancy_history: ['id_penghuni', 'no_kamar', 'tanggal_mulai', 'tanggal_selesasi'],
  booking: ['no_booking', 'id_penghuni', 'tanggal_booking', 'kamar_no', 'durasi_bulan', 'harga_disepakati', 'status_booking', 'alasan_cancel', 'sumber_leads'],
  invoice_sewa: ['id', 'id_penghuni', 'periode_awal', 'no_kamar', 'jumlah_bulan', 'harga_sewa', 'tipe_kamar', 'void_pada'],
  invoice_dp: ['id', 'no_kamar', 'tipe_kamar', 'harga_kamar', 'void_pada'],
  akt_akun: ['kode', 'nama', 'kelompok', 'saldo_normal', 'arus_kas'],
  akt_transaksi: ['id', 'tanggal', 'membalik_id'],
  akt_jurnal: ['id', 'transaksi_id', 'akun_kode', 'debit', 'kredit'],
  akt_tagihan: ['id', 'nomor', 'id_penghuni', 'jenis', 'periode_awal', 'periode_akhir', 'bruto', 'diskon', 'pajak', 'transaksi_id', 'void_pada'],
  akt_alokasi: ['id', 'transaksi_id', 'tagihan_id', 'nominal'],
  akt_jadwal_cicilan: ['tagihan_id', 'ke', 'nominal', 'jatuh_tempo'],
  akt_tagihan_saldo: ['tagihan_id', 'total', 'dibayar', 'sisa'],
  tr_pendaftaran: ['no_booking', 'pekerjaan'],
  leads: ['id', 'tanggal', 'kamar_dicari', 'budget', 'sumber_leads'],
  survey: ['id', 'tanggal_survey', 'kamar_ditinjau'],
  waiting_list: ['id', 'tipe', 'budget_max'],
  maintenance_cm: ['id_tiket', 'tanggal_lapor', 'tanggal_selesai', 'kategori', 'lokasi_item', 'biaya', 'status', 'durasi_perbaikan_hari'],
  maintenance_pm: ['id_tiket', 'tanggal_lapor', 'tanggal_selesai', 'kategori', 'lokasi_item', 'biaya', 'status', 'durasi_perbaikan_hari'],
  kamar_maintenance: ['no_kamar', 'dibuka_pada', 'ditutup_pada'],
  kamar_harga_log: ['id', 'no_kamar', 'tipe_kamar', 'tier', 'harga_lama', 'harga_baru', 'diubah_pada']
};

/* Pencatatan lama yang sudah dipensiunkan. Tidak boleh dibaca ETL; hanya berkas ini yang menyebutnya. */
export const TABEL_WARISAN = ['payment', 'jurnal_transaksi', 'coa', 'income_non_rent'] as const;
