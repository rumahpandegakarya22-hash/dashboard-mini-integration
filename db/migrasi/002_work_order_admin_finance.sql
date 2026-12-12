-- Work order dipakai juga oleh Admin dan Finance. SQLite tidak bisa mengubah CHECK, jadi tabel dibuat ulang.
-- Nama divisi divalidasi di aplikasi. Biaya maintenance yang tadinya ke Admin dipindah ke Finance.
BEGIN;
CREATE TABLE work_orders_baru (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal_input TEXT NOT NULL,
  petugas TEXT NOT NULL,
  divisi_asal TEXT NOT NULL,
  lokasi_item TEXT NOT NULL,
  kategori TEXT NOT NULL,
  deskripsi TEXT NOT NULL,
  prioritas TEXT NOT NULL CHECK(prioritas IN ('Tinggi','Sedang','Rendah','Darurat')),
  tujuan_divisi TEXT NOT NULL,
  target_deadline TEXT, catatan TEXT, bukti_foto_url TEXT,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','In Progress','Complete')),
  created_by TEXT, created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT,
  pic TEXT, completed_by TEXT,
  nominal INTEGER,
  ref_tiket TEXT,
  no_kamar TEXT
);
INSERT INTO work_orders_baru (id, tanggal_input, petugas, divisi_asal, lokasi_item, kategori, deskripsi, prioritas,
    tujuan_divisi, target_deadline, catatan, bukti_foto_url, status, created_by, created_at, updated_at, pic, completed_by, nominal, ref_tiket, no_kamar)
  SELECT id, tanggal_input, petugas, divisi_asal, lokasi_item, kategori, deskripsi, prioritas,
    CASE WHEN tujuan_divisi = 'Admin' AND nominal > 0 THEN 'Finance' ELSE tujuan_divisi END,
    target_deadline, catatan, bukti_foto_url, status, created_by, created_at, updated_at, pic, completed_by, nominal, ref_tiket, no_kamar
  FROM work_orders;
DROP TABLE work_orders;
ALTER TABLE work_orders_baru RENAME TO work_orders;
COMMIT;
