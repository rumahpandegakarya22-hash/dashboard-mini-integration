-- Skema dasar (tanpa data), diekspor dari database hidup 2026-12-09.

CREATE TABLE IF NOT EXISTS "active_tenant" (
	"kamar_id" text PRIMARY KEY REFERENCES "kamar"("id_kamar"),
	`email` text UNIQUE,
	`nama_lengkap` text NOT NULL,
	`nama_panggilan` text,
	`no_kamar` text,
	`pekerjaan` text,
	`instansi` text,
	`no_hp` text,
	`nomor_darurat_1` text,
	`hubungan_kontak_darurat_1` text,
	`nama_kontak_darurat_1` text,
	`nomor_darurat_2` text,
	`hubungan_kontak_darurat_2` text,
	`nama_kontak_darurat_2` text,
	`tanggal_lahir` text,
	`link_identitas` text,
	`asal_daerah` text,
	`tanggal_masuk` text,
	`created_at` numeric DEFAULT CURRENT_TIMESTAMP,
	`updated_at` numeric DEFAULT CURRENT_TIMESTAMP,
	"id_penghuni" text UNIQUE, tambahan_listrik INTEGER, `Barang Tambahan` text, nopol TEXT, nama_kendaraan TEXT, barang_tambahan TEXT,
	FOREIGN KEY("id_penghuni") REFERENCES "occupancy_history"("id_penghuni")
);

CREATE TABLE IF NOT EXISTS app_config (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL DEFAULT '',
  updated_by TEXT,
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS aset_tetap (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  nama               TEXT NOT NULL,
  kategori           TEXT NOT NULL CHECK (kategori IN ('Bangunan','Elektronik','Furniture','Peralatan Operasional')),
  harga_perolehan    INTEGER NOT NULL,
  nilai_residu       INTEGER NOT NULL DEFAULT 0,
  tanggal_perolehan  TEXT NOT NULL,              -- YYYY-MM-DD
  umur_bulan         INTEGER NOT NULL,            -- masa manfaat (bulan)
  aktif              INTEGER NOT NULL DEFAULT 1,
  catatan            TEXT,
  created_at         TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
, nilai_buku INTEGER);

CREATE TABLE IF NOT EXISTS aturan_pelanggaran (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kode           TEXT NOT NULL UNIQUE,
  nama           TEXT NOT NULL,
  kelompok       TEXT NOT NULL CHECK (kelompok IN ('ringan', 'sedang', 'berat')),
  poin           INTEGER NOT NULL DEFAULT 0 CHECK (poin >= 0),
  bukti          TEXT NOT NULL DEFAULT '',
  denda_satuan   INTEGER NOT NULL DEFAULT 0,
  satuan         TEXT,
  surat_langsung INTEGER,
  batas_ulang    INTEGER,
  aktif          INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  ts           TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  request_id   TEXT,
  username     TEXT,
  role         TEXT,
  module_id    TEXT,
  action       TEXT CHECK (action IN ('CREATE', 'UPDATE')),
  target       TEXT,
  row_ref      INTEGER,
  old_data     TEXT,                    -- JSON string
  new_data     TEXT,                    -- JSON string
  duration_sec REAL,
  status       TEXT CHECK (status IN ('sukses', 'gagal')),
  error        TEXT
);

CREATE TABLE IF NOT EXISTS booking (
  no_booking          TEXT PRIMARY KEY,
  id_penghuni         TEXT REFERENCES occupancy_history(id_penghuni) DEFERRABLE INITIALLY DEFERRED,
  tanggal_booking     TEXT,
  nama_penyewa        TEXT,
  no_hp               TEXT,
  kamar_no            INTEGER REFERENCES kamar(no_kamar),
  tgl_masuk           TEXT,
  durasi_bulan        INTEGER,
  tgl_keluar_est      TEXT,
  harga_disepakati    INTEGER,
  status_booking      TEXT,
  alasan_cancel       TEXT,
  sumber_leads        TEXT,
  catatan             TEXT
, tambahan_listrik INTEGER, deposit INTEGER NOT NULL DEFAULT 0, nopol TEXT, nama_kendaraan TEXT, barang_tambahan TEXT);

CREATE TABLE IF NOT EXISTS checkout_log (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  id_penghuni          TEXT REFERENCES occupancy_history (id_penghuni),
  penghuni_label       TEXT NOT NULL,          -- format baku "KTD-x — Nama"
  no_kamar             TEXT NOT NULL,
  tanggal_checkout     TEXT NOT NULL,
  tgl_masuk            TEXT,
  ada_tunggakan        TEXT NOT NULL CHECK (ada_tunggakan IN ('Ya', 'Tidak')),
  nominal_tunggakan    INTEGER NOT NULL DEFAULT 0,
  pengembalian_deposit INTEGER NOT NULL DEFAULT 0,
  kondisi_kamar        TEXT NOT NULL CHECK (kondisi_kamar IN ('Baik', 'Perlu Perbaikan', 'Rusak')),
  catatan_kerusakan    TEXT,
  diinput_oleh         TEXT,
  created_at           TEXT DEFAULT (CURRENT_TIMESTAMP)
, no_rekening TEXT, nama_rekening TEXT, nama_bank TEXT, kamar_siap_pada TEXT, kamar_siap_oleh TEXT);

CREATE TABLE IF NOT EXISTS coa (
  kode                INTEGER PRIMARY KEY,
  nama_akun           TEXT NOT NULL UNIQUE,
  tipe_akun           TEXT,
  saldo_normal        TEXT,   
  kategori_arus_kas   TEXT,
  grup_laporan        TEXT
);

CREATE TABLE IF NOT EXISTS content (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tgl_post       TEXT,     
  platform       TEXT,
  tipe_konten    TEXT,
  judul_caption  TEXT,
  jam_tayang     TEXT,     
  link_post      TEXT,
  jam            TEXT,     
  status         TEXT,
  likes          INTEGER,
  komentar       INTEGER,
  share_saves    INTEGER,
  reach          INTEGER,
  catatan        TEXT,
  engagement     INTEGER,
  er_persen      REAL      
, biaya_produksi INTEGER);

CREATE TABLE IF NOT EXISTS csat_response (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  id_penghuni  TEXT NOT NULL REFERENCES occupancy_history (id_penghuni),
  periode      TEXT NOT NULL,
  skor         INTEGER NOT NULL CHECK (skor BETWEEN 1 AND 5),
  komentar     TEXT,
  dicatat_oleh TEXT,
  created_at   TEXT DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE (id_penghuni, periode)
);

CREATE TABLE IF NOT EXISTS daily_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tanggal TEXT NOT NULL,         -- Disarankan format YYYY-MM-DD (contoh: 2026-06-23)
    task TEXT NOT NULL,
    pic TEXT NOT NULL,
    divisi TEXT NOT NULL CHECK(divisi IN ('Admin', 'Cleaning', 'Finance', 'Inspeksi', 'Maintenance', 'Marketing', 'Sales')),
    deadline TEXT NOT NULL,       -- Disarankan format YYYY-MM-DD
    status TEXT NOT NULL CHECK(status IN ('Pending', 'In Progress', 'Complete')) DEFAULT 'Pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS dokumen (
  id_dokumen   TEXT PRIMARY KEY,   
  judul        TEXT,
  role         TEXT,
  link_drive   TEXT
);

CREATE TABLE IF NOT EXISTS feedback (
    id_feedback INTEGER PRIMARY KEY AUTOINCREMENT,
    id_penghuni TEXT NOT NULL,
    nama TEXT NOT NULL,
    no_kamar INTEGER NOT NULL REFERENCES kamar(no_kamar),
    category TEXT NOT NULL CHECK(category IN ('Internet', 'Listrik', 'Air', 'AC', 'kebersihan', 'Keamanan', 'Fasilitas', 'Pelayanan', 'Lainnya')),
    deskripsi TEXT,
    status TEXT, reported_at TEXT,
    FOREIGN KEY (id_penghuni) REFERENCES occupancy_history(id_penghuni)
);

CREATE TABLE IF NOT EXISTS income_non_rent (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tanggal TEXT NOT NULL,
        nama_transaksi TEXT NOT NULL,
        jumlah REAL NOT NULL DEFAULT 0,
        keterangan TEXT,
        created_at INTEGER DEFAULT (unixepoch())
      );

CREATE TABLE IF NOT EXISTS inspeksi_fasilitas (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal             TEXT NOT NULL,
  area_fasilitas      TEXT NOT NULL,
  kondisi_ditemukan   TEXT NOT NULL,
  kategori            TEXT NOT NULL,
  tindak_lanjut_perlu TEXT NOT NULL,
  petugas             TEXT NOT NULL,
  catatan             TEXT,
  created_at          TEXT DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS inspeksi_kebersihan (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal       TEXT NOT NULL,
  area          TEXT NOT NULL,
  hasil_kondisi TEXT NOT NULL,
  temuan        TEXT,
  tindak_lanjut TEXT,
  petugas       TEXT NOT NULL,
  created_at    TEXT DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS invoice_dp (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    no_inv              TEXT NOT NULL UNIQUE,
    id_penghuni         TEXT REFERENCES occupancy_history(id_penghuni),
    nama                TEXT NOT NULL,
    email               TEXT,
    tanggal_pembayaran  TEXT,
    no_kamar            TEXT NOT NULL,
    tipe_kamar          TEXT,
    jumlah              INTEGER DEFAULT 1,
    harga_kamar         INTEGER,
    subtotal            INTEGER,
    pajak               INTEGER,
    diskon              INTEGER,
    grand_total         INTEGER NOT NULL,
    checked             INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT DEFAULT (CURRENT_TIMESTAMP)
  , void_pada TEXT, void_oleh TEXT, void_alasan TEXT, koreksi_dari TEXT);

CREATE TABLE IF NOT EXISTS invoice_sewa (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  no_inv              TEXT NOT NULL,
  id_penghuni         TEXT REFERENCES occupancy_history(id_penghuni), -- nullable: sheet gak punya kolom id, backfill via UPDATE di bawah
  nama                TEXT NOT NULL,
  email               TEXT,
  tanggal_pembayaran  TEXT,                       -- 'YYYY-MM-DD', NULL = belum bayar
  periode_awal        TEXT,                       -- 'YYYY-MM-DD'
  periode_akhir       TEXT,                       -- 'YYYY-MM-DD'
  no_kamar            TEXT NOT NULL,
  jumlah_bulan        INTEGER,                    -- kolom "Jumlah" di sheet = jumlah bulan sewa
  jumlah_denda        INTEGER,                    -- kolom "Jumlah Denda" = qty denda
  harga_sewa          INTEGER,                    -- kolom "Sewa" = tarif per bulan
  tambahan_listrik    INTEGER,                    -- tarif listrik per bulan
  denda               INTEGER,                    -- tarif denda per unit
  total_sewa          INTEGER,                    -- harga_sewa x jumlah_bulan
  total_listrik       INTEGER,                    -- tambahan_listrik x jumlah_bulan
  total_denda         INTEGER,                    -- denda x jumlah_denda
  diskon              INTEGER,
  pajak               INTEGER,
  subtotal            INTEGER,
  grand_total         INTEGER,                    -- total_sewa + total_listrik + total_denda - diskon + pajak
  tipe_kamar          TEXT,
  checked             INTEGER NOT NULL DEFAULT 0, -- 0/1, kolom checkbox "Check" di sheet
  created_at          TEXT DEFAULT (CURRENT_TIMESTAMP)
, void_pada TEXT, void_oleh TEXT, void_alasan TEXT, koreksi_dari TEXT);

CREATE TABLE IF NOT EXISTS jurnal_transaksi (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal            TEXT,     
  akun_debit_kode    INTEGER REFERENCES coa(kode),
  akun_kredit_kode   INTEGER REFERENCES coa(kode),
  nominal            INTEGER,
  keterangan         TEXT,
  kategori           TEXT
, grup_id TEXT, void_dari INTEGER, dibalik_oleh INTEGER, koreksi_dari TEXT);

CREATE TABLE IF NOT EXISTS kalkulator_skenario (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  nama         TEXT NOT NULL,
  data         TEXT NOT NULL,
  versi        INTEGER NOT NULL DEFAULT 1,
  dibuat_oleh  TEXT NOT NULL,
  diubah_oleh  TEXT NOT NULL,
  dibuat_pada  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  diubah_pada  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  dihapus_pada TEXT
);

CREATE TABLE IF NOT EXISTS kamar (
  id_kamar        TEXT PRIMARY KEY,       
  no_kamar        INTEGER NOT NULL UNIQUE,
  tipe_kamar      TEXT,
  luas_m2         REAL,
  lantai          INTEGER,
  fasilitas       TEXT,
  harga_bulan     INTEGER,
  harga_3bulan    INTEGER,
  harga_6bulan    INTEGER,
  harga_9bulan    INTEGER,
  harga_tahun     INTEGER,
  status          TEXT,
  catatan         TEXT
, listrik INTEGER, `harga_2bulan` integer);

CREATE TABLE IF NOT EXISTS kamar_maintenance (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  no_kamar     TEXT NOT NULL,
  sumber       TEXT NOT NULL CHECK (sumber IN ('manual', 'pengaduan', 'inspeksi', 'work_order')),
  ref          TEXT NOT NULL DEFAULT '',
  alasan       TEXT,
  dibuka_oleh  TEXT,
  dibuka_pada  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  ditutup_oleh TEXT,
  ditutup_pada TEXT
);

CREATE TABLE IF NOT EXISTS kecelakaan_kerja (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal      TEXT NOT NULL,
  lokasi       TEXT NOT NULL,
  petugas      TEXT NOT NULL,
  kronologi    TEXT NOT NULL,
  tindakan     TEXT,
  dicatat_oleh TEXT,
  created_at   TEXT DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS kondisi_kamar (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  id_kamar              TEXT NOT NULL,
  no_kamar              INTEGER NOT NULL,
  id_penghuni           TEXT,
  nama_penghuni         TEXT,


  item01_awal           TEXT CHECK (item01_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item02_awal           TEXT CHECK (item02_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item03_awal           TEXT CHECK (item03_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item04_awal           TEXT CHECK (item04_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item05_awal           TEXT CHECK (item05_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item06_awal           TEXT CHECK (item06_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item07_awal           TEXT CHECK (item07_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item08_awal           TEXT CHECK (item08_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item09_awal           TEXT CHECK (item09_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item10_awal           TEXT CHECK (item10_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item11_awal           TEXT CHECK (item11_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item12_awal           TEXT CHECK (item12_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item13_awal           TEXT CHECK (item13_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item14_awal           TEXT CHECK (item14_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item15_awal           TEXT CHECK (item15_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item16_awal           TEXT CHECK (item16_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item17_awal           TEXT CHECK (item17_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item18_awal           TEXT CHECK (item18_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item19_awal           TEXT CHECK (item19_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item20_awal           TEXT CHECK (item20_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item21_awal           TEXT CHECK (item21_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item22_awal           TEXT CHECK (item22_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item23_awal           TEXT CHECK (item23_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item24_awal           TEXT CHECK (item24_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item25_awal           TEXT CHECK (item25_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item26_awal           TEXT CHECK (item26_awal IN ('Baik','Perlu Perbaikan','Rusak','N/A')),


  item01_akhir          TEXT CHECK (item01_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item02_akhir          TEXT CHECK (item02_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item03_akhir          TEXT CHECK (item03_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item04_akhir          TEXT CHECK (item04_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item05_akhir          TEXT CHECK (item05_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item06_akhir          TEXT CHECK (item06_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item07_akhir          TEXT CHECK (item07_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item08_akhir          TEXT CHECK (item08_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item09_akhir          TEXT CHECK (item09_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item10_akhir          TEXT CHECK (item10_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item11_akhir          TEXT CHECK (item11_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item12_akhir          TEXT CHECK (item12_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item13_akhir          TEXT CHECK (item13_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item14_akhir          TEXT CHECK (item14_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item15_akhir          TEXT CHECK (item15_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item16_akhir          TEXT CHECK (item16_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item17_akhir          TEXT CHECK (item17_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item18_akhir          TEXT CHECK (item18_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item19_akhir          TEXT CHECK (item19_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item20_akhir          TEXT CHECK (item20_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item21_akhir          TEXT CHECK (item21_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item22_akhir          TEXT CHECK (item22_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item23_akhir          TEXT CHECK (item23_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item24_akhir          TEXT CHECK (item24_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item25_akhir          TEXT CHECK (item25_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),
  item26_akhir          TEXT CHECK (item26_akhir IN ('Baik','Perlu Perbaikan','Rusak','N/A')),


  catatan_awal          TEXT,
  catatan_akhir         TEXT,
  tindak_lanjut         TEXT,


  tanggal_cek_awal      TEXT,
  tanggal_cek_akhir     TEXT,


  pic                   TEXT,
  approved_checkin_by   TEXT,
  approved_checkout_by  TEXT,
  status_checkin        TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status_checkin IN ('Draft','Menunggu','Disetujui','Ditolak')),
  status_checkout       TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status_checkout IN ('Draft','Menunggu','Disetujui','Ditolak')),

  created_at            TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at            TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
, deposit_dikembalikan INTEGER, catatan_deposit TEXT);

CREATE TABLE IF NOT EXISTS "kondisi_kamar_foto" (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  kondisi_kamar_id INTEGER NOT NULL REFERENCES kondisi_kamar(id) ON DELETE CASCADE,
  fase             TEXT NOT NULL CHECK (fase IN ('awal','akhir')),
  item_no          INTEGER CHECK (item_no IS NULL OR (item_no BETWEEN 1 AND 26)),
  url              TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS kpi_target (
  kunci TEXT PRIMARY KEY,
  nilai REAL NOT NULL,
  diubah_oleh TEXT,
  diubah_pada TEXT
);

CREATE TABLE IF NOT EXISTS kri_aturan (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  nama             TEXT NOT NULL,
  fasilitas        TEXT NOT NULL,
  jenis_perawatan  TEXT,
  interval_hari    INTEGER NOT NULL,
  akan_datang_hari INTEGER NOT NULL DEFAULT 14,
  tanggal_awal     TEXT NOT NULL,
  aktif            INTEGER NOT NULL DEFAULT 1,
  dibuat_oleh      TEXT,
  dibuat_pada      TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS kri_fasilitas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nama        TEXT NOT NULL,
  aktif       INTEGER NOT NULL DEFAULT 1,
  dibuat_oleh TEXT,
  dibuat_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS kri_pengingat_log (
  aturan_id    INTEGER NOT NULL,
  jatuh_tempo  TEXT NOT NULL,
  tahap        TEXT NOT NULL,
  putaran      INTEGER NOT NULL DEFAULT 0,
  dikirim_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (aturan_id, jatuh_tempo, tahap, putaran)
);

CREATE TABLE IF NOT EXISTS laporan_riwayat (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  periode      TEXT NOT NULL,
  jenis        TEXT NOT NULL,
  nama_file    TEXT NOT NULL,
  drive_url    TEXT,
  dibuat_oleh  TEXT,
  created_at   TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS leads (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,  
  tanggal             TEXT,      
  nama_leads          TEXT,
  no_hp_wa            TEXT,
  sumber_leads        TEXT,
  platform            TEXT,
  kamar_dicari        TEXT,      
  budget              INTEGER,
  checkin_rencana     TEXT,      
  status_leads        TEXT,
  tindak_lanjut       TEXT,
  pic                 TEXT,
  tanggal_fu          TEXT,      
  keterangan          TEXT
, masuk_pada TEXT, chat_pertama_pada TEXT);

CREATE TABLE IF NOT EXISTS logbook_divisi (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal    TEXT,     
  task       TEXT,
  pic        TEXT,     
  divisi     TEXT,
  deadline   TEXT,     
  status     TEXT
);

CREATE TABLE IF NOT EXISTS maintenance_cm (
  id_tiket                TEXT PRIMARY KEY,   
  no_urut                 INTEGER,
  tanggal_kerusakan       TEXT,   
  tanggal_lapor           TEXT,   
  tanggal_selesai         TEXT,   
  sumber_laporan          TEXT,
  lokasi_item             TEXT,
  kategori                TEXT,
  penyebab                TEXT,
  kode                    TEXT,
  deskripsi_kerusakan     TEXT,
  prioritas               TEXT,
  pelaksana               TEXT,
  vendor                  TEXT,   
  biaya                   INTEGER,
  status                  TEXT,
  catatan_dokumentasi     TEXT,
  durasi_perbaikan_hari   INTEGER,
  sla                     TEXT
, lapor_pada TEXT, ditindak_pada TEXT);

CREATE TABLE IF NOT EXISTS maintenance_pm (
  id_tiket                TEXT PRIMARY KEY,   
  no_urut                 INTEGER,
  tanggal_lapor           TEXT,   
  tanggal_selesai         TEXT,   
  sumber_laporan          TEXT,   
  lokasi_item             TEXT,   
  kategori                TEXT,
  penyebab                TEXT,
  kode                    TEXT,
  deskripsi_kerusakan     TEXT,
  prioritas               TEXT,
  pelaksana               TEXT,
  vendor                  TEXT,
  biaya                   INTEGER,
  status                  TEXT,
  catatan_dokumentasi     TEXT,
  durasi_perbaikan_hari   INTEGER,
  sla                     TEXT
);

CREATE TABLE IF NOT EXISTS occupancy_history (
    id_penghuni TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    no_kamar TEXT NOT NULL,
    tanggal_mulai TEXT NOT NULL, -- Format standard SQLite untuk tanggal: YYYY-MM-DD
    tanggal_selesasi TEXT
, status TEXT, tambahan_listrik INTEGER, nopol TEXT, nama_kendaraan TEXT, barang_tambahan TEXT);

CREATE TABLE IF NOT EXISTS "payment" (
    id_payment       TEXT PRIMARY KEY,
    id_penghuni      TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
    invoice_dp_id    INTEGER REFERENCES invoice_dp(id),
    invoice_sewa_id  INTEGER REFERENCES invoice_sewa(id),
    periode_awal     TEXT,
    periode_akhir    TEXT,
    amount           REAL NOT NULL,
    payment_date     TEXT,
    payment_method   TEXT CHECK(payment_method IN ('Transfer','Qris','Cash')),
    status           TEXT NOT NULL CHECK(status IN ('Pending','Paid','Partial','Overdue','Cancelled','Refund')),
    notes            TEXT,
    created_at       TEXT DEFAULT (CURRENT_TIMESTAMP),
    CHECK ((invoice_dp_id IS NOT NULL) + (invoice_sewa_id IS NOT NULL) = 1)
  );

CREATE TABLE IF NOT EXISTS pelanggaran_peraturan (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal      TEXT NOT NULL,
  id_penghuni  TEXT NOT NULL REFERENCES occupancy_history (id_penghuni),
  jenis        TEXT NOT NULL,
  deskripsi    TEXT NOT NULL,
  tindakan     TEXT,
  dicatat_oleh TEXT,
  created_at   TEXT DEFAULT (CURRENT_TIMESTAMP)
, aturan_id INTEGER, kode TEXT, poin INTEGER, poin_eskalasi INTEGER, jendela_eskalasi_hari INTEGER, jumlah_satuan INTEGER, denda_satuan INTEGER, masa_hangus_hari INTEGER, hari_bersih INTEGER, poin_turun INTEGER, jam TEXT, area TEXT, bukti_url TEXT, saksi TEXT, diberitahu_pada TEXT, keberatan_pada TEXT, keberatan_alasan TEXT, status TEXT, diputus_oleh TEXT, diputus_pada TEXT, void_pada TEXT, void_oleh TEXT, void_alasan TEXT, surat_langsung INTEGER, berlaku_pada TEXT, tangga_salinan TEXT);

CREATE TABLE IF NOT EXISTS penyusutan_posting (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  aset_id    INTEGER NOT NULL REFERENCES aset_tetap(id) ON DELETE CASCADE,
  periode    TEXT NOT NULL,                       -- YYYY-MM
  nominal    INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE (aset_id, periode)
);

CREATE TABLE IF NOT EXISTS promotion (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  tgl_mulai           TEXT,     
  tgl_selesai         TEXT,     
  nama_promosi        TEXT,
  platform            TEXT,
  tipe                TEXT,
  budget              INTEGER,
  spend_aktual        INTEGER,
  target_leads        INTEGER,
  leads_aktual        INTEGER,
  booking_dr_promo    INTEGER,
  roi_persen          REAL,
  status              TEXT,
  cpl                 INTEGER,
  conv_lead_booking   REAL,
  roi_kotor           REAL
);

CREATE TABLE IF NOT EXISTS sanksi_penghuni (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  id_penghuni    TEXT NOT NULL REFERENCES occupancy_history (id_penghuni),
  pelanggaran_id INTEGER NOT NULL REFERENCES pelanggaran_peraturan (id),
  jenis          TEXT NOT NULL CHECK (jenis IN ('tangga', 'langsung', 'satuan')),
  ambang         INTEGER NOT NULL DEFAULT 0,
  nama           TEXT NOT NULL,
  denda          INTEGER NOT NULL DEFAULT 0,
  jatuh_tempo    TEXT,
  status         TEXT NOT NULL DEFAULT 'belum_dilaksanakan' CHECK (status IN ('belum_dilaksanakan', 'selesai', 'dibatalkan')),
  dibayar_pada   TEXT,
  jurnal_id      INTEGER, dipertahankan INTEGER NOT NULL DEFAULT 0,
  UNIQUE (pelanggaran_id, jenis, ambang)
);

CREATE TABLE IF NOT EXISTS settings (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  grup    TEXT NOT NULL,               -- mis. 'LOG_SALES', 'LOG_MARKETING'
  kolom   TEXT NOT NULL,               -- mis. 'Dari Mana', 'Hasil Survey'
  nilai   TEXT NOT NULL,
  urutan  INTEGER NOT NULL DEFAULT 0,  -- jaga urutan tampil dropdown
  aktif   INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
  UNIQUE (grup, kolom, nilai)
);

CREATE TABLE IF NOT EXISTS survey (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  id_survey           TEXT,      
  tanggal_survey      TEXT,      
  nama_calon_penyewa  TEXT,
  no_hp               TEXT,
  sumber              TEXT,
  kamar_ditinjau      TEXT,
  jam_survey          TEXT,
  durasi_menit        INTEGER,
  feedback            TEXT,
  keberatan_kendala   TEXT,
  hasil_survey        TEXT,
  tindak_lanjut       TEXT,
  pic                 TEXT,
  tanggal_fu_survey   TEXT,      
  no_booking          TEXT REFERENCES booking(no_booking)
);

CREATE TABLE IF NOT EXISTS tagihan_pengingat_log (
  id_penghuni  TEXT NOT NULL,
  jatuh_tempo  TEXT NOT NULL,
  tahap        TEXT NOT NULL,
  dikirim_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (id_penghuni, jatuh_tempo, tahap)
);

CREATE TABLE IF NOT EXISTS tangga_sanksi (
  ambang      INTEGER PRIMARY KEY CHECK (ambang > 0),
  nama        TEXT NOT NULL,
  denda       INTEGER NOT NULL DEFAULT 0,
  tindakan    TEXT NOT NULL DEFAULT '',
  pesan       TEXT NOT NULL DEFAULT '',
  akhiri_sewa INTEGER NOT NULL DEFAULT 0 CHECK (akhiri_sewa IN (0, 1))
);

CREATE TABLE IF NOT EXISTS tenant_complain (
    id_complain TEXT PRIMARY KEY,
    id_penghuni TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('Internet', 'Listrik', 'Air', 'AC', 'kebersihan', 'Keamanan', 'Fasilitas', 'Pelayanan', 'Lainnya')),
    title TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL,
    reported_at TEXT DEFAULT (CURRENT_TIMESTAMP),
    resolved_at TEXT, response_note TEXT, responded_by TEXT, responded_at TEXT, tipe TEXT, kelompok TEXT, subkategori TEXT, kategori_lainnya TEXT,
    FOREIGN KEY (id_penghuni) REFERENCES occupancy_history(id_penghuni)
);

CREATE TABLE IF NOT EXISTS tenant_docs (
    id_docs TEXT PRIMARY KEY,
    id_penghuni TEXT NOT NULL,
    doc_type TEXT NOT NULL CHECK(doc_type IN ('KTP', 'SIM', 'Paspor', 'KTM', 'KK', 'Surat Kontrak', 'Surat Jaminan')),
    file_name TEXT NOT NULL,
    file_url TEXT NOT NULL,
    upload_at TEXT DEFAULT (CURRENT_TIMESTAMP),
    upload_by TEXT,
    notes TEXT,
    FOREIGN KEY (id_penghuni) REFERENCES occupancy_history(id_penghuni)
);

CREATE TABLE IF NOT EXISTS tr_account (
  id_penghuni    TEXT PRIMARY KEY REFERENCES occupancy_history(id_penghuni),
  clerk_user_id  TEXT NOT NULL UNIQUE,
  claimed_at     TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  revoked_at     TEXT,
  created_at     TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at     TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS tr_checkout_request (
  id                TEXT PRIMARY KEY,
  id_penghuni       TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
  no_kamar          TEXT NOT NULL,                 -- snapshot kamar saat mengajukan
  tanggal_checkout  TEXT NOT NULL,                 -- rencana keluar 'YYYY-MM-DD'
  alasan            TEXT NOT NULL,
  catatan           TEXT,

  status            TEXT NOT NULL DEFAULT 'Menunggu'
                      CHECK (status IN ('Menunggu','Disetujui','Ditolak','Dibatalkan','Selesai')),
  response_note     TEXT,                          -- catatan pengelola saat memproses
  processed_by      TEXT,
  processed_at      TEXT,

  created_at        TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at        TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
, no_rekening TEXT, nama_rekening TEXT, nama_bank TEXT);

CREATE TABLE IF NOT EXISTS tr_claim_code (
  id_penghuni TEXT PRIMARY KEY REFERENCES occupancy_history(id_penghuni),
  code_hash   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS tr_complain_photo (
  id           TEXT PRIMARY KEY,
  id_complain  TEXT NOT NULL REFERENCES tenant_complain(id_complain),
  id_penghuni  TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
  file_url     TEXT NOT NULL,
  file_type    TEXT NOT NULL,
  file_size    INTEGER NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS tr_complain_sync (
  id_complain       TEXT PRIMARY KEY REFERENCES tenant_complain(id_complain),
  last_status       TEXT NOT NULL,
  last_notified_at  TEXT,
  updated_at        TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS "tr_exit_survey" (
  id                    TEXT PRIMARY KEY,
  periode               TEXT NOT NULL,

  rating_kebersihan_umum INTEGER NOT NULL CHECK (rating_kebersihan_umum BETWEEN 1 AND 5),
  rating_furniture       INTEGER NOT NULL CHECK (rating_furniture BETWEEN 1 AND 5),
  rating_air             INTEGER NOT NULL CHECK (rating_air BETWEEN 1 AND 5),
  rating_wifi            INTEGER NOT NULL CHECK (rating_wifi BETWEEN 1 AND 5),
  rating_keamanan        INTEGER NOT NULL CHECK (rating_keamanan BETWEEN 1 AND 5),
  rating_bangunan        INTEGER NOT NULL CHECK (rating_bangunan BETWEEN 1 AND 5),
  masukan_fasilitas      TEXT NOT NULL,

  rating_keramahan       INTEGER NOT NULL CHECK (rating_keramahan BETWEEN 1 AND 5),
  rating_respon          INTEGER NOT NULL CHECK (rating_respon BETWEEN 1 AND 5),
  rating_aturan_jelas    INTEGER NOT NULL CHECK (rating_aturan_jelas BETWEEN 1 AND 5),
  rating_aturan_relevan  INTEGER NOT NULL CHECK (rating_aturan_relevan BETWEEN 1 AND 5),
  rating_pembayaran      INTEGER NOT NULL CHECK (rating_pembayaran BETWEEN 1 AND 5),
  masukan_pengelola      TEXT NOT NULL,

  puas                   INTEGER NOT NULL CHECK (puas IN (0, 1)),
  rekomendasi            INTEGER NOT NULL CHECK (rekomendasi IN (0, 1)),
  disukai                TEXT NOT NULL,
  tidak_disukai          TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS tr_feedback_anonim (
  id       TEXT PRIMARY KEY,
  periode  TEXT NOT NULL,
  rating   INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  komentar TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS tr_feedback_partisipasi (
  id_penghuni TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
  periode     TEXT NOT NULL,
  PRIMARY KEY (id_penghuni, periode)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS tr_feedback_rutin (
  id_penghuni TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
  periode     TEXT NOT NULL,            -- 'YYYY-MM'
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  komentar    TEXT,
  created_at  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (id_penghuni, periode)
);

CREATE TABLE IF NOT EXISTS tr_information_board (
  id            TEXT PRIMARY KEY,
  type          TEXT NOT NULL CHECK (type IN ('rule', 'announcement')),
  title         TEXT NOT NULL,
  content       TEXT NOT NULL,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  published_at  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  created_at    TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at    TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  created_by    TEXT,
  updated_by    TEXT,
  deleted_at    TEXT,
  deleted_by    TEXT
);

CREATE TABLE IF NOT EXISTS tr_invoice_reminder_sync (
  invoice_sewa_id  INTEGER NOT NULL REFERENCES invoice_sewa(id),
  offset_hari      INTEGER NOT NULL,
  sent_at          TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (invoice_sewa_id, offset_hari)
);

CREATE TABLE IF NOT EXISTS "tr_kamar_wifi" (
	`id_kamar` text PRIMARY KEY,
	`username` text,
	`password` text,
	`catatan` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP,
	`updated_by` text,
	CONSTRAINT `fk_tr_kamar_wifi_id_kamar_kamar_id_kamar_fk` FOREIGN KEY (`id_kamar`) REFERENCES `kamar`(`id_kamar`)
);

CREATE TABLE IF NOT EXISTS tr_kontrak_persetujuan (
  no_booking   TEXT PRIMARY KEY REFERENCES booking(no_booking),
  versi        TEXT NOT NULL,
  disetujui_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  ip           TEXT
);

CREATE TABLE IF NOT EXISTS tr_masukan_anonim (
  id               TEXT PRIMARY KEY,
  kode_samaran     TEXT NOT NULL,
  jenis            TEXT NOT NULL CHECK (jenis IN ('Komplain','Saran','Kritik')),
  category         TEXT NOT NULL CHECK (category IN ('Internet', 'Listrik', 'Air', 'AC', 'kebersihan', 'Keamanan', 'Fasilitas', 'Pelayanan', 'Lainnya')),
  kelompok         TEXT,
  subkategori      TEXT NOT NULL,
  kategori_lainnya TEXT,
  judul            TEXT NOT NULL,
  isi              TEXT NOT NULL,
  periode          TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'Menunggu',
  response_note    TEXT,
  responded_by     TEXT,
  responded_at     TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS tr_notification_preference (
  id_penghuni     TEXT PRIMARY KEY REFERENCES occupancy_history(id_penghuni),
  push_enabled    INTEGER NOT NULL DEFAULT 1 CHECK (push_enabled IN (0, 1)),
  email_enabled   INTEGER NOT NULL DEFAULT 1 CHECK (email_enabled IN (0, 1)),
  in_app_enabled  INTEGER NOT NULL DEFAULT 1 CHECK (in_app_enabled IN (0, 1)),
  created_at      TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at      TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS tr_payment_proof (
  id               TEXT PRIMARY KEY,
  id_penghuni      TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
  invoice_sewa_id  INTEGER REFERENCES invoice_sewa(id),
  invoice_dp_id    INTEGER REFERENCES invoice_dp(id),
  file_url         TEXT NOT NULL,
  file_type        TEXT NOT NULL,
  file_size        INTEGER NOT NULL,
  catatan          TEXT,
  verified_at      TEXT,
  verified_by      TEXT,
  created_at       TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP), rejected_at TEXT, rejected_by TEXT, rejected_reason TEXT,
  CHECK ((invoice_sewa_id IS NOT NULL) + (invoice_dp_id IS NOT NULL) = 1)
);

CREATE TABLE IF NOT EXISTS tr_pendaftaran (
  no_booking        TEXT PRIMARY KEY REFERENCES booking(no_booking),

  -- Data diri
  email             TEXT NOT NULL,
  nama_lengkap      TEXT NOT NULL,
  nama_panggilan    TEXT,
  asal_daerah       TEXT,
  no_hp             TEXT NOT NULL,          -- disimpan format 62xxxxxxxxxx
  no_kamar          TEXT NOT NULL,
  rencana_masuk     TEXT NOT NULL,          -- 'YYYY-MM-DD'
  pekerjaan         TEXT NOT NULL CHECK (pekerjaan IN ('Karyawati', 'Mahasiswi')),
  program_studi     TEXT,                   -- '-' bila bukan mahasiswi
  institusi         TEXT NOT NULL,

  -- Kontak darurat 1 wajib, 2 opsional
  darurat1_nama     TEXT NOT NULL,
  darurat1_nomor    TEXT NOT NULL,
  darurat1_relasi   TEXT NOT NULL,
  darurat2_nama     TEXT,
  darurat2_nomor    TEXT,
  darurat2_relasi   TEXT,

  -- Barang bawaan
  jumlah_gadget     INTEGER NOT NULL CHECK (jumlah_gadget BETWEEN 1 AND 5),
  barang_elektronik TEXT,                   -- selain kipas, HP, laptop, tablet, rice cooker

  -- Dokumen di Google Drive (disajikan lewat route terproteksi)
  url_identitas     TEXT NOT NULL,
  url_bukti_dp      TEXT NOT NULL,

  created_at        TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at        TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
, nopol TEXT, nama_kendaraan TEXT);

CREATE TABLE IF NOT EXISTS tr_push_subscription (
  id           TEXT PRIMARY KEY,
  endpoint     TEXT NOT NULL UNIQUE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  id_penghuni  TEXT REFERENCES occupancy_history(id_penghuni),
  created_at   TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at   TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  deleted_at   TEXT
);

CREATE TABLE IF NOT EXISTS tr_rate_limit (
  kunci   TEXT NOT NULL,
  jendela INTEGER NOT NULL,
  jumlah  INTEGER NOT NULL,
  PRIMARY KEY (kunci, jendela)
);

CREATE TABLE IF NOT EXISTS vendor (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,  
  nama_vendor   TEXT,
  kategori      TEXT,
  nomor_telp    TEXT,
  hasil         TEXT
);

CREATE TABLE IF NOT EXISTS "waiting_list" (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nama VARCHAR(255) NOT NULL,
    nomor_whatsapp VARCHAR(20),
    link_whatsapp VARCHAR(255),
    tipe VARCHAR(255),               -- Menyimpan tag tipe (misal: 'Classic, Comfy') dalam 1 kolom
    rencana_tanggal VARCHAR(100),   -- Pakai VARCHAR karena ada isi teks seperti 'Segera' atau format tanggal variatif
    budget_max DECIMAL(12, 2),      -- Menyimpan nominal angka (contoh: 900000.00)
    status VARCHAR(100),            -- Misal: 'Dapat Kos', 'Sudah di FU'
    keterangan TEXT
);

CREATE TABLE IF NOT EXISTS "work_orders" (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tanggal_input TEXT NOT NULL,
    petugas TEXT NOT NULL,
    divisi_asal TEXT NOT NULL CHECK(divisi_asal IN ('Inspeksi','Cleaning','Maintenance')),
    lokasi_item TEXT NOT NULL,
    kategori TEXT NOT NULL,
    deskripsi TEXT NOT NULL,
    prioritas TEXT NOT NULL CHECK(prioritas IN ('Tinggi','Sedang','Rendah','Darurat')),
    tujuan_divisi TEXT NOT NULL CHECK(tujuan_divisi IN ('Cleaning','Maintenance','Inspeksi','Admin')),
    target_deadline TEXT, catatan TEXT, bukti_foto_url TEXT,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','In Progress','Complete')),
    created_by TEXT, created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT,
    pic TEXT, completed_by TEXT,
    nominal INTEGER,
    ref_tiket TEXT
  , no_kamar TEXT);

CREATE INDEX IF NOT EXISTS idx_active_tenant_nopol ON active_tenant (nopol);

CREATE INDEX IF NOT EXISTS idx_audit_log_module ON audit_log (module_id, ts);

CREATE INDEX IF NOT EXISTS idx_audit_log_ts ON audit_log (ts);

CREATE INDEX IF NOT EXISTS idx_booking_status ON booking(status_booking);

CREATE INDEX IF NOT EXISTS idx_checkout_log_tanggal ON checkout_log (tanggal_checkout);

CREATE INDEX IF NOT EXISTS idx_complain_status ON tenant_complain (status, reported_at);

CREATE INDEX IF NOT EXISTS idx_feedback_penghuni ON feedback (id_penghuni, reported_at);

CREATE INDEX IF NOT EXISTS idx_inspeksi_fasilitas_tanggal ON inspeksi_fasilitas (tanggal);

CREATE INDEX IF NOT EXISTS idx_inspeksi_kebersihan_tanggal ON inspeksi_kebersihan (tanggal);

CREATE INDEX IF NOT EXISTS idx_invoice_dp_penghuni ON invoice_dp(id_penghuni);

CREATE INDEX IF NOT EXISTS idx_invoice_sewa_no_inv   ON invoice_sewa(no_inv);

CREATE INDEX IF NOT EXISTS idx_jurnal_debit ON jurnal_transaksi (akun_debit_kode);

CREATE INDEX IF NOT EXISTS idx_jurnal_grup ON jurnal_transaksi (grup_id);

CREATE INDEX IF NOT EXISTS idx_jurnal_kredit ON jurnal_transaksi (akun_kredit_kode);

CREATE INDEX IF NOT EXISTS idx_jurnal_tanggal ON jurnal_transaksi (tanggal);

CREATE INDEX IF NOT EXISTS idx_kalkulator_aktif ON kalkulator_skenario (dihapus_pada, diubah_pada);

CREATE INDEX IF NOT EXISTS idx_kamar_maintenance_kamar ON kamar_maintenance (no_kamar, ditutup_pada);

CREATE INDEX IF NOT EXISTS idx_kamar_tipe ON kamar(tipe_kamar);

CREATE INDEX IF NOT EXISTS idx_kecelakaan_tanggal ON kecelakaan_kerja (tanggal);

CREATE INDEX IF NOT EXISTS idx_kkfoto_kondisi ON kondisi_kamar_foto(kondisi_kamar_id);

CREATE INDEX IF NOT EXISTS idx_kondisi_kamar_kamar ON kondisi_kamar (id_kamar);

CREATE INDEX IF NOT EXISTS idx_kondisi_kamar_penghuni ON kondisi_kamar (id_penghuni);

CREATE INDEX IF NOT EXISTS idx_laporan_riwayat_jenis_periode ON laporan_riwayat (jenis, periode);

CREATE INDEX IF NOT EXISTS idx_occ_status ON occupancy_history(status);

CREATE INDEX IF NOT EXISTS idx_occupancy_nopol ON occupancy_history (nopol);

CREATE INDEX IF NOT EXISTS idx_payment_invoice_dp ON payment(invoice_dp_id);

CREATE INDEX IF NOT EXISTS idx_payment_invoice_sewa ON payment(invoice_sewa_id);

CREATE INDEX IF NOT EXISTS idx_payment_penghuni ON payment(id_penghuni);

CREATE INDEX IF NOT EXISTS idx_pelanggaran_tanggal ON pelanggaran_peraturan (tanggal);

CREATE INDEX IF NOT EXISTS idx_penyusutan_aset ON penyusutan_posting (aset_id);

CREATE INDEX IF NOT EXISTS idx_sanksi_penghuni ON sanksi_penghuni (id_penghuni, status);

CREATE INDEX IF NOT EXISTS idx_settings_lookup ON settings (grup, kolom, aktif, urutan);

CREATE INDEX IF NOT EXISTS idx_tasks_divisi_tanggal ON daily_tasks(divisi, tanggal);

CREATE INDEX IF NOT EXISTS idx_tr_account_clerk ON tr_account (clerk_user_id);

CREATE INDEX IF NOT EXISTS idx_tr_board_type ON tr_information_board (type, published_at);

CREATE INDEX IF NOT EXISTS idx_tr_checkout_req_penghuni ON tr_checkout_request (id_penghuni, created_at);

CREATE INDEX IF NOT EXISTS idx_tr_checkout_req_status ON tr_checkout_request (status, created_at);

CREATE INDEX IF NOT EXISTS idx_tr_pendaftaran_kamar ON tr_pendaftaran (no_kamar, created_at);

CREATE INDEX IF NOT EXISTS idx_tr_photo_complain ON tr_complain_photo (id_complain);

CREATE INDEX IF NOT EXISTS idx_tr_proof_antrean ON tr_payment_proof (verified_at, rejected_at, created_at);

CREATE INDEX IF NOT EXISTS idx_tr_proof_penghuni ON tr_payment_proof (id_penghuni, created_at);

CREATE INDEX IF NOT EXISTS idx_tr_proof_sewa ON tr_payment_proof (invoice_sewa_id);

CREATE INDEX IF NOT EXISTS idx_tr_push_penghuni ON tr_push_subscription (id_penghuni);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kamar_maintenance_terbuka
  ON kamar_maintenance (no_kamar, sumber, ref) WHERE ditutup_pada IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_kri_aturan_nama ON kri_aturan (lower(nama));

CREATE UNIQUE INDEX IF NOT EXISTS uq_kri_fasilitas_nama ON kri_fasilitas (lower(nama));

CREATE TRIGGER IF NOT EXISTS trg_booking_checkin_ins
AFTER INSERT ON booking WHEN NEW.status_booking = 'Check-in'
BEGIN
  UPDATE booking SET id_penghuni = printf('KTD-%s-%03d', substr(strftime('%Y%m', COALESCE(NEW.tgl_masuk, NEW.tanggal_booking, 'now')), 3), COALESCE((
      SELECT MAX(CAST(substr(id_penghuni, -3) AS INTEGER)) FROM (
        SELECT id_penghuni FROM occupancy_history
        UNION ALL SELECT id_penghuni FROM booking WHERE id_penghuni IS NOT NULL
      ) WHERE substr(id_penghuni, 5, 4) = substr(strftime('%Y%m', COALESCE(NEW.tgl_masuk, NEW.tanggal_booking, 'now')), 3)), 0) + 1)
   WHERE no_booking = NEW.no_booking AND (NEW.id_penghuni IS NULL OR NEW.id_penghuni = '');
  INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai, tanggal_selesasi, status)
  SELECT b.id_penghuni, NEW.nama_penyewa, CAST(NEW.kamar_no AS TEXT),
         COALESCE(NEW.tgl_masuk, NEW.tanggal_booking, date('now')), NULL, 'Check-in'
    FROM booking b WHERE b.no_booking = NEW.no_booking
  ON CONFLICT(id_penghuni) DO UPDATE SET
    status='Check-in', tanggal_selesasi=NULL, nama=excluded.nama,
    no_kamar=excluded.no_kamar, tanggal_mulai=excluded.tanggal_mulai;
  INSERT INTO active_tenant (kamar_id, no_kamar, nama_lengkap, no_hp, tanggal_masuk, id_penghuni)
  SELECT 'KTD-'||NEW.kamar_no, CAST(NEW.kamar_no AS TEXT), NEW.nama_penyewa, NEW.no_hp,
         COALESCE(NEW.tgl_masuk, NEW.tanggal_booking), b.id_penghuni
    FROM booking b WHERE b.no_booking = NEW.no_booking
  ON CONFLICT(kamar_id) DO UPDATE SET
    nama_lengkap=excluded.nama_lengkap, no_hp=excluded.no_hp,
    tanggal_masuk=excluded.tanggal_masuk, id_penghuni=excluded.id_penghuni,
    updated_at=CURRENT_TIMESTAMP;
END;

CREATE TRIGGER IF NOT EXISTS trg_booking_checkin_upd
AFTER UPDATE OF status_booking ON booking
WHEN NEW.status_booking = 'Check-in' AND (OLD.status_booking IS NULL OR OLD.status_booking <> 'Check-in')
BEGIN
  UPDATE booking SET id_penghuni = printf('KTD-%s-%03d', substr(strftime('%Y%m', COALESCE(NEW.tgl_masuk, NEW.tanggal_booking, 'now')), 3), COALESCE((
      SELECT MAX(CAST(substr(id_penghuni, -3) AS INTEGER)) FROM (
        SELECT id_penghuni FROM occupancy_history
        UNION ALL SELECT id_penghuni FROM booking WHERE id_penghuni IS NOT NULL
      ) WHERE substr(id_penghuni, 5, 4) = substr(strftime('%Y%m', COALESCE(NEW.tgl_masuk, NEW.tanggal_booking, 'now')), 3)), 0) + 1)
   WHERE no_booking = NEW.no_booking AND (NEW.id_penghuni IS NULL OR NEW.id_penghuni = '');
  INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai, tanggal_selesasi, status)
  SELECT b.id_penghuni, NEW.nama_penyewa, CAST(NEW.kamar_no AS TEXT),
         COALESCE(NEW.tgl_masuk, NEW.tanggal_booking, date('now')), NULL, 'Check-in'
    FROM booking b WHERE b.no_booking = NEW.no_booking
  ON CONFLICT(id_penghuni) DO UPDATE SET
    status='Check-in', tanggal_selesasi=NULL, nama=excluded.nama,
    no_kamar=excluded.no_kamar, tanggal_mulai=excluded.tanggal_mulai;
  INSERT INTO active_tenant (kamar_id, no_kamar, nama_lengkap, no_hp, tanggal_masuk, id_penghuni)
  SELECT 'KTD-'||NEW.kamar_no, CAST(NEW.kamar_no AS TEXT), NEW.nama_penyewa, NEW.no_hp,
         COALESCE(NEW.tgl_masuk, NEW.tanggal_booking), b.id_penghuni
    FROM booking b WHERE b.no_booking = NEW.no_booking
  ON CONFLICT(kamar_id) DO UPDATE SET
    nama_lengkap=excluded.nama_lengkap, no_hp=excluded.no_hp,
    tanggal_masuk=excluded.tanggal_masuk, id_penghuni=excluded.id_penghuni,
    updated_at=CURRENT_TIMESTAMP;
END;

CREATE TRIGGER IF NOT EXISTS trg_booking_checkout_upd
AFTER UPDATE OF status_booking ON booking
WHEN NEW.status_booking = 'Check-out' AND (OLD.status_booking IS NULL OR OLD.status_booking <> 'Check-out')
 AND NEW.id_penghuni IS NOT NULL AND NEW.id_penghuni <> ''
BEGIN
  UPDATE occupancy_history SET status='Check-out',
    tanggal_selesasi = COALESCE(NEW.tgl_keluar_est, date('now'))
  WHERE id_penghuni = NEW.id_penghuni;
  DELETE FROM active_tenant WHERE id_penghuni = NEW.id_penghuni;
END;

CREATE TRIGGER IF NOT EXISTS trg_tr_account_cabut_del
AFTER DELETE ON active_tenant
WHEN OLD.id_penghuni IS NOT NULL
BEGIN
  UPDATE tr_account SET revoked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
   WHERE id_penghuni = OLD.id_penghuni AND revoked_at IS NULL;
  UPDATE tr_push_subscription SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
   WHERE id_penghuni = OLD.id_penghuni AND deleted_at IS NULL;
END;

CREATE TRIGGER IF NOT EXISTS trg_tr_account_cabut_upd
AFTER UPDATE OF id_penghuni ON active_tenant
WHEN OLD.id_penghuni IS NOT NULL AND OLD.id_penghuni IS NOT NEW.id_penghuni
BEGIN
  UPDATE tr_account SET revoked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
   WHERE id_penghuni = OLD.id_penghuni AND revoked_at IS NULL;
  UPDATE tr_push_subscription SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
   WHERE id_penghuni = OLD.id_penghuni AND deleted_at IS NULL;
  UPDATE tr_account SET revoked_at = NULL, updated_at = CURRENT_TIMESTAMP
   WHERE id_penghuni = NEW.id_penghuni AND revoked_at IS NOT NULL;
END;

CREATE TRIGGER IF NOT EXISTS trg_tr_account_pulih_ins
AFTER INSERT ON active_tenant
WHEN NEW.id_penghuni IS NOT NULL
BEGIN
  UPDATE tr_account SET revoked_at = NULL, updated_at = CURRENT_TIMESTAMP
   WHERE id_penghuni = NEW.id_penghuni AND revoked_at IS NOT NULL;
END;
