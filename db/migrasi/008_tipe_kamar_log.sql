BEGIN;

CREATE TABLE kamar_harga_log_baru (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  no_kamar    INTEGER,
  tipe_id     INTEGER,
  tipe_kamar  TEXT,
  tier        TEXT NOT NULL CHECK (tier IN ('1','2','3','6','9','12')),
  harga_lama  INTEGER,
  harga_baru  INTEGER,
  diubah_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO kamar_harga_log_baru (id, no_kamar, tipe_kamar, tier, harga_lama, harga_baru, diubah_pada)
SELECT id, no_kamar, tipe_kamar, tier, harga_lama, harga_baru, diubah_pada FROM kamar_harga_log;

-- Trigger lama dihapus lebih dulu: RENAME gagal jika ada trigger yang merujuk tabel yang sudah di-DROP.
DROP TRIGGER trg_kamar_harga_log;
DROP TABLE kamar_harga_log;
ALTER TABLE kamar_harga_log_baru RENAME TO kamar_harga_log;

CREATE INDEX idx_kamar_harga_log_tipe ON kamar_harga_log (tipe_kamar, diubah_pada);

CREATE TRIGGER trg_kamar_harga_log_no_update BEFORE UPDATE ON kamar_harga_log
BEGIN SELECT RAISE(ABORT, 'log harga tidak boleh diubah'); END;

CREATE TRIGGER trg_kamar_harga_log_no_delete BEFORE DELETE ON kamar_harga_log
BEGIN SELECT RAISE(ABORT, 'log harga tidak boleh dihapus'); END;

CREATE TRIGGER trg_tipe_kamar_harga_log AFTER UPDATE OF harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun ON tipe_kamar
BEGIN
  INSERT INTO kamar_harga_log (no_kamar, tipe_id, tipe_kamar, tier, harga_lama, harga_baru)
  SELECT NULL, NEW.id, NEW.nama, '1', OLD.harga_bulan, NEW.harga_bulan WHERE OLD.harga_bulan IS NOT NEW.harga_bulan;
  INSERT INTO kamar_harga_log (no_kamar, tipe_id, tipe_kamar, tier, harga_lama, harga_baru)
  SELECT NULL, NEW.id, NEW.nama, '2', OLD.harga_2bulan, NEW.harga_2bulan WHERE OLD.harga_2bulan IS NOT NEW.harga_2bulan;
  INSERT INTO kamar_harga_log (no_kamar, tipe_id, tipe_kamar, tier, harga_lama, harga_baru)
  SELECT NULL, NEW.id, NEW.nama, '3', OLD.harga_3bulan, NEW.harga_3bulan WHERE OLD.harga_3bulan IS NOT NEW.harga_3bulan;
  INSERT INTO kamar_harga_log (no_kamar, tipe_id, tipe_kamar, tier, harga_lama, harga_baru)
  SELECT NULL, NEW.id, NEW.nama, '6', OLD.harga_6bulan, NEW.harga_6bulan WHERE OLD.harga_6bulan IS NOT NEW.harga_6bulan;
  INSERT INTO kamar_harga_log (no_kamar, tipe_id, tipe_kamar, tier, harga_lama, harga_baru)
  SELECT NULL, NEW.id, NEW.nama, '9', OLD.harga_9bulan, NEW.harga_9bulan WHERE OLD.harga_9bulan IS NOT NEW.harga_9bulan;
  INSERT INTO kamar_harga_log (no_kamar, tipe_id, tipe_kamar, tier, harga_lama, harga_baru)
  SELECT NULL, NEW.id, NEW.nama, '12', OLD.harga_tahun, NEW.harga_tahun WHERE OLD.harga_tahun IS NOT NEW.harga_tahun;
END;

COMMIT;
