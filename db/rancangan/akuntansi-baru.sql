-- RANCANGAN, belum diterapkan ke database mana pun. Sengaja di luar db/migrasi
-- supaya `npm run migrate` tidak ikut menjalankannya.
-- Awalan akt_ supaya berdampingan dengan tabel lama selama peralihan.
-- Acuan: SAK EMKM (basis akrual, pembukuan berpasangan). Semua nominal rupiah bulat.

CREATE TABLE akt_akun (
  kode         INTEGER PRIMARY KEY,
  nama         TEXT NOT NULL UNIQUE,
  kelompok     TEXT NOT NULL CHECK (kelompok IN ('Aset','Liabilitas','Ekuitas','Pendapatan','Beban')),
  saldo_normal TEXT NOT NULL CHECK (saldo_normal IN ('Debit','Kredit')),
  arus_kas     TEXT NOT NULL CHECK (arus_kas IN ('Operasi','Investasi','Pendanaan')),
  kas_bank     INTEGER NOT NULL DEFAULT 0 CHECK (kas_bank IN (0,1)),
  aktif        INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0,1)),
  -- Akun anak per barang (induk 1004) atau per alat (induk 1503), mis. 1004001.
  induk_kode   INTEGER REFERENCES akt_akun(kode),
  -- Dipakai jurnal otomatis: nama boleh diubah, tidak boleh dihapus atau dinonaktifkan.
  sistem       INTEGER NOT NULL DEFAULT 0 CHECK (sistem IN (0,1)),
  -- Id barang atau alat di database inventory yang terpisah.
  sumber_ref   TEXT UNIQUE
);

-- Kepala jurnal umum: satu baris per kejadian.
CREATE TABLE akt_transaksi (
  id          TEXT PRIMARY KEY,
  tanggal     TEXT NOT NULL CHECK (date(tanggal) IS NOT NULL),
  jenis       TEXT NOT NULL,
  keterangan  TEXT NOT NULL,
  kategori    TEXT NOT NULL DEFAULT 'Operasional' CHECK (kategori IN ('Operasional','Non-Operasional')),
  sumber      TEXT NOT NULL DEFAULT 'manual' CHECK (sumber IN ('manual','sistem')),
  id_penghuni TEXT REFERENCES occupancy_history(id_penghuni),
  pihak       TEXT,
  lampiran_id TEXT,
  membalik_id TEXT UNIQUE REFERENCES akt_transaksi(id),
  alasan      TEXT,
  dibuat_oleh TEXT NOT NULL,
  dibuat_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  -- Validasi bukti: input manual wajib berlampiran. Jurnal pembalik dan jurnal sistem dikecualikan.
  CHECK (sumber = 'sistem' OR membalik_id IS NOT NULL OR COALESCE(lampiran_id, '') <> ''),
  CHECK (membalik_id IS NULL OR COALESCE(alasan, '') <> '')
);
CREATE INDEX idx_akt_transaksi_tanggal ON akt_transaksi (tanggal);

CREATE TABLE akt_jurnal (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  transaksi_id TEXT NOT NULL REFERENCES akt_transaksi(id),
  akun_kode    INTEGER NOT NULL REFERENCES akt_akun(kode),
  debit        INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
  kredit       INTEGER NOT NULL DEFAULT 0 CHECK (kredit >= 0),
  CHECK ((debit > 0) <> (kredit > 0))
);
CREATE INDEX idx_akt_jurnal_transaksi ON akt_jurnal (transaksi_id);
CREATE INDEX idx_akt_jurnal_akun ON akt_jurnal (akun_kode);

CREATE TABLE akt_tagihan (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  nomor           TEXT NOT NULL UNIQUE,
  id_penghuni     TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
  jenis           TEXT NOT NULL CHECK (jenis IN ('sewa','denda','selisih_kamar','tambahan')),
  periode_awal    TEXT,
  periode_akhir   TEXT,
  bruto           INTEGER NOT NULL CHECK (bruto > 0),
  diskon          INTEGER NOT NULL DEFAULT 0 CHECK (diskon >= 0 AND diskon <= bruto),
  pajak           INTEGER NOT NULL DEFAULT 0 CHECK (pajak >= 0),
  total           INTEGER GENERATED ALWAYS AS (bruto - diskon + pajak) STORED,
  transaksi_id    TEXT NOT NULL REFERENCES akt_transaksi(id),
  invoice_sewa_id INTEGER REFERENCES invoice_sewa(id),  -- dibaca Teman Rara
  void_pada       TEXT,
  void_alasan     TEXT
);
CREATE INDEX idx_akt_tagihan_penghuni ON akt_tagihan (id_penghuni);

-- Pelunasan tagihan: dari uang masuk (cicilan atau penuh) atau dari uang muka (DP).
CREATE TABLE akt_alokasi (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  transaksi_id TEXT NOT NULL REFERENCES akt_transaksi(id),
  tagihan_id   INTEGER NOT NULL REFERENCES akt_tagihan(id),
  nominal      INTEGER NOT NULL CHECK (nominal > 0)
);
CREATE INDEX idx_akt_alokasi_tagihan ON akt_alokasi (tagihan_id);

-- Satu-satunya sumber total, dibayar, dan sisa (dipakai juga oleh Teman Rara).
-- Pelunasan dari transaksi yang dibalik tidak dihitung.
CREATE VIEW akt_tagihan_saldo AS
SELECT t.id AS tagihan_id, t.nomor, t.id_penghuni, t.jenis, t.invoice_sewa_id, t.periode_akhir,
       t.void_pada, t.total, COALESCE(SUM(a.nominal), 0) AS dibayar,
       t.total - COALESCE(SUM(a.nominal), 0) AS sisa
FROM akt_tagihan t
LEFT JOIN akt_alokasi a ON a.tagihan_id = t.id
  AND NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = a.transaksi_id)
GROUP BY t.id;

CREATE TABLE akt_rekonsiliasi (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  periode     TEXT NOT NULL,
  akun_kode   INTEGER NOT NULL REFERENCES akt_akun(kode),
  saldo_buku  INTEGER NOT NULL,
  saldo_nyata INTEGER NOT NULL,
  catatan     TEXT,
  oleh        TEXT NOT NULL,
  dibuat_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE (periode, akun_kode)
);

CREATE TABLE akt_periode_tutup (
  periode      TEXT PRIMARY KEY CHECK (periode GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  dikunci_oleh TEXT NOT NULL,
  dikunci_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

-- Periode terkunci menolak jurnal baru.
CREATE TRIGGER akt_tolak_periode_tutup BEFORE INSERT ON akt_transaksi
WHEN EXISTS (SELECT 1 FROM akt_periode_tutup WHERE periode = substr(NEW.tanggal, 1, 7))
BEGIN SELECT RAISE(ABORT, 'Periode sudah dikunci'); END;

-- Jurnal tidak diubah atau dihapus; koreksi lewat jurnal pembalik.
CREATE TRIGGER akt_transaksi_tetap_u BEFORE UPDATE ON akt_transaksi
BEGIN SELECT RAISE(ABORT, 'Transaksi tidak boleh diubah, buat jurnal pembalik'); END;
CREATE TRIGGER akt_transaksi_tetap_d BEFORE DELETE ON akt_transaksi
BEGIN SELECT RAISE(ABORT, 'Transaksi tidak boleh dihapus, buat jurnal pembalik'); END;
CREATE TRIGGER akt_jurnal_tetap_u BEFORE UPDATE ON akt_jurnal
BEGIN SELECT RAISE(ABORT, 'Jurnal tidak boleh diubah, buat jurnal pembalik'); END;
CREATE TRIGGER akt_jurnal_tetap_d BEFORE DELETE ON akt_jurnal
BEGIN SELECT RAISE(ABORT, 'Jurnal tidak boleh dihapus, buat jurnal pembalik'); END;

-- Keseimbangan tidak bisa dipaksa per baris; view ini harus selalu kosong.
CREATE VIEW akt_transaksi_timpang AS
SELECT transaksi_id, SUM(debit) AS debit, SUM(kredit) AS kredit
FROM akt_jurnal GROUP BY transaksi_id HAVING SUM(debit) <> SUM(kredit);

-- Daftar akun awal (kode mengikuti catatan pemilik), untuk disesuaikan.
INSERT INTO akt_akun (kode, nama, kelompok, saldo_normal, arus_kas, kas_bank) VALUES
  (1001, 'Kas',                           'Aset',       'Debit',  'Operasi',   1),
  (1002, 'Bank Operasional',              'Aset',       'Debit',  'Operasi',   1),
  (1003, 'Piutang Sewa',                  'Aset',       'Debit',  'Operasi',   0),
  (1004, 'Persediaan',                    'Aset',       'Debit',  'Operasi',   0),
  (1005, 'Biaya Dibayar di Muka',         'Aset',       'Debit',  'Operasi',   0),
  (1006, 'Bank Laba',                     'Aset',       'Debit',  'Operasi',   1),
  (1501, 'Tanah',                         'Aset',       'Debit',  'Investasi', 0),
  (1502, 'Bangunan',                      'Aset',       'Debit',  'Investasi', 0),
  (1503, 'Peralatan',                     'Aset',       'Debit',  'Investasi', 0),
  (1504, 'Furnitur',                      'Aset',       'Debit',  'Investasi', 0),
  (1505, 'Elektronik',                    'Aset',       'Debit',  'Investasi', 0),
  (1591, 'Akumulasi Penyusutan Bangunan', 'Aset',       'Kredit', 'Investasi', 0),
  (1592, 'Akumulasi Penyusutan Peralatan','Aset',       'Kredit', 'Investasi', 0),
  (1593, 'Akumulasi Penyusutan Furnitur', 'Aset',       'Kredit', 'Investasi', 0),
  (1594, 'Akumulasi Penyusutan Elektronik', 'Aset',       'Kredit', 'Investasi', 0),
  (2001, 'Utang Usaha',                   'Liabilitas', 'Kredit', 'Operasi',   0),
  (2002, 'Utang Listrik',                 'Liabilitas', 'Kredit', 'Operasi',   0),
  (2003, 'Utang Air',                     'Liabilitas', 'Kredit', 'Operasi',   0),
  (2004, 'Pendapatan Diterima di Muka',   'Liabilitas', 'Kredit', 'Operasi',   0),
  (2005, 'Deposit Penghuni',              'Liabilitas', 'Kredit', 'Operasi',   0),
  (2006, 'Utang Pajak',                   'Liabilitas', 'Kredit', 'Operasi',   0),
  (2007, 'Utang Beban Lain',              'Liabilitas', 'Kredit', 'Operasi',   0),
  (2008, 'Utang Sewa',                    'Liabilitas', 'Kredit', 'Operasi',   0),
  (2009, 'Pembelian Belum Dilengkapi',   'Liabilitas', 'Kredit', 'Operasi',   0),
  (2501, 'Utang Bank',                    'Liabilitas', 'Kredit', 'Pendanaan', 0),
  (3001, 'Modal Pemilik',                 'Ekuitas',    'Kredit', 'Pendanaan', 0),
  (3002, 'Tambahan Modal',                'Ekuitas',    'Kredit', 'Pendanaan', 0),
  (3003, 'Prive',                         'Ekuitas',    'Debit',  'Pendanaan', 0),
  (3004, 'Laba Ditahan',                  'Ekuitas',    'Kredit', 'Pendanaan', 0),
  (4001, 'Pendapatan Sewa Kamar',         'Pendapatan', 'Kredit', 'Operasi',   0),
  (4002, 'Pendapatan Laundry',            'Pendapatan', 'Kredit', 'Operasi',   0),
  (4003, 'Pendapatan Parkir',             'Pendapatan', 'Kredit', 'Operasi',   0),
  (4004, 'Pendapatan Lainnya',            'Pendapatan', 'Kredit', 'Operasi',   0),
  (4005, 'Pendapatan Denda',              'Pendapatan', 'Kredit', 'Operasi',   0),
  (4006, 'Pendapatan Listrik Tambahan',   'Pendapatan', 'Kredit', 'Operasi',   0),
  (4007, 'Laba Penjualan Aset',           'Pendapatan', 'Kredit', 'Investasi', 0),
  (4901, 'Diskon Sewa',                   'Pendapatan', 'Debit',  'Operasi',   0),
  (5001, 'Beban Listrik',                 'Beban',      'Debit',  'Operasi',   0),
  (5002, 'Beban Air',                     'Beban',      'Debit',  'Operasi',   0),
  (5003, 'Beban Internet',                'Beban',      'Debit',  'Operasi',   0),
  (5004, 'Beban Kebersihan',              'Beban',      'Debit',  'Operasi',   0),
  (5005, 'Beban Perawatan',               'Beban',      'Debit',  'Operasi',   0),
  (5006, 'Beban Gaji',                    'Beban',      'Debit',  'Operasi',   0),
  (5007, 'Beban Penyusutan',              'Beban',      'Debit',  'Operasi',   0),
  (5008, 'Beban Administrasi',            'Beban',      'Debit',  'Operasi',   0),
  (5009, 'Beban Pemasaran',               'Beban',      'Debit',  'Operasi',   0),
  (5010, 'Beban Bunga',                   'Beban',      'Debit',  'Operasi',   0),
  (5011, 'Beban Pajak',                   'Beban',      'Debit',  'Operasi',   0),
  (5012, 'Beban Iuran Lingkungan',        'Beban',      'Debit',  'Operasi',   0),
  (5013, 'Beban Perlengkapan dan Bahan',  'Beban',      'Debit',  'Operasi',   0),
  (5014, 'Beban Software dan Langganan',  'Beban',      'Debit',  'Operasi',   0);

UPDATE akt_akun SET sistem = 1
WHERE kode IN (1003,1004,1005,1503,1592,2001,2004,2005,2006,2009,2501,3001,3003,4001,4005,4901,5007,5010,5013);

-- Akun boleh ditambah, diedit, dan dihapus dengan tiga pagar.
CREATE TRIGGER akt_akun_hapus BEFORE DELETE ON akt_akun
WHEN OLD.sistem = 1
  OR EXISTS (SELECT 1 FROM akt_jurnal WHERE akun_kode = OLD.kode)
  OR EXISTS (SELECT 1 FROM akt_akun WHERE induk_kode = OLD.kode)
  OR EXISTS (SELECT 1 FROM akt_rekonsiliasi WHERE akun_kode = OLD.kode)
BEGIN SELECT RAISE(ABORT, 'Akun terpakai tidak bisa dihapus, nonaktifkan saja'); END;

CREATE TRIGGER akt_akun_struktur BEFORE UPDATE OF kode, kelompok, saldo_normal, kas_bank ON akt_akun
WHEN (NEW.kode <> OLD.kode OR NEW.kelompok <> OLD.kelompok
      OR NEW.saldo_normal <> OLD.saldo_normal OR NEW.kas_bank <> OLD.kas_bank)
  AND (OLD.sistem = 1 OR EXISTS (SELECT 1 FROM akt_jurnal WHERE akun_kode = OLD.kode))
BEGIN SELECT RAISE(ABORT, 'Kode dan jenis akun terpakai tidak bisa diubah'); END;

CREATE TRIGGER akt_akun_sistem BEFORE UPDATE OF aktif, sistem ON akt_akun
WHEN OLD.sistem = 1 AND (NEW.aktif = 0 OR NEW.sistem = 0)
BEGIN SELECT RAISE(ABORT, 'Akun sistem tidak bisa dinonaktifkan'); END;

-- Akun nonaktif tidak menerima jurnal baru.
CREATE TRIGGER akt_jurnal_akun_aktif BEFORE INSERT ON akt_jurnal
WHEN (SELECT aktif FROM akt_akun WHERE kode = NEW.akun_kode) = 0
BEGIN SELECT RAISE(ABORT, 'Akun sudah nonaktif'); END;

