-- KRI perawatan: aturan jadwal perawatan rutin dan log anti-dobel pesan Telegram.
-- Status (lewat, akan datang, aman) tidak disimpan: dihitung saat dibaca dari tiket maintenance_pm yang Selesai.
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

CREATE UNIQUE INDEX IF NOT EXISTS uq_kri_aturan_nama ON kri_aturan (lower(nama));

-- Daftar fasilitas yang dipantau KRI. Dipakai sebagai satu-satunya pilihan Fasilitas/Item di form Perawatan Preventif dan di aturan KRI.
CREATE TABLE IF NOT EXISTS kri_fasilitas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nama        TEXT NOT NULL,
  aktif       INTEGER NOT NULL DEFAULT 1,
  dibuat_oleh TEXT,
  dibuat_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kri_fasilitas_nama ON kri_fasilitas (lower(nama));

-- Aturan yang sudah ada otomatis menambahkan fasilitasnya ke daftar.
INSERT OR IGNORE INTO kri_fasilitas (nama) SELECT DISTINCT fasilitas FROM kri_aturan;

CREATE TABLE IF NOT EXISTS kri_pengingat_log (
  aturan_id    INTEGER NOT NULL,
  jatuh_tempo  TEXT NOT NULL,
  tahap        TEXT NOT NULL,
  putaran      INTEGER NOT NULL DEFAULT 0,
  dikirim_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (aturan_id, jatuh_tempo, tahap, putaran)
);
