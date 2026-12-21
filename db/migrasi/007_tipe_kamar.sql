BEGIN;

CREATE TABLE tipe_kamar (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  nama         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  harga_bulan  INTEGER,
  harga_2bulan INTEGER,
  harga_3bulan INTEGER,
  harga_6bulan INTEGER,
  harga_9bulan INTEGER,
  harga_tahun  INTEGER,
  luas_m2      REAL,
  fasilitas    TEXT
);

-- Trigger pengaman (dibuat lalu dihapus; Turso menolak TEMP TRIGGER): RAISE hanya valid di dalam trigger. Berhenti jika satu tipe punya harga_bulan berbeda antar kamar.
-- json_extract dengan path rusak dipakai agar pesan error memuat nama tipe (RAISE hanya menerima teks tetap).
CREATE TRIGGER cek_harga_tipe_kamar AFTER INSERT ON tipe_kamar
WHEN (SELECT COUNT(DISTINCT harga_bulan) FROM main.kamar WHERE TRIM(tipe_kamar) = NEW.nama) > 1
BEGIN
  SELECT json_extract('{}', '$ harga beda antar kamar pada tipe: ' || NEW.nama);
  SELECT RAISE(ABORT, 'Tipe kamar punya harga_bulan berbeda antar kamar');
END;

INSERT INTO tipe_kamar (nama, harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun, luas_m2, fasilitas)
SELECT TRIM(tipe_kamar), harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun, luas_m2, fasilitas
FROM kamar k
WHERE TRIM(COALESCE(tipe_kamar, '')) != ''
  AND no_kamar = (SELECT MIN(no_kamar) FROM kamar WHERE TRIM(tipe_kamar) = TRIM(k.tipe_kamar) COLLATE NOCASE);

DROP TRIGGER cek_harga_tipe_kamar;

ALTER TABLE kamar ADD COLUMN tipe_id INTEGER REFERENCES tipe_kamar(id);

UPDATE kamar SET tipe_id = (SELECT id FROM tipe_kamar WHERE nama = TRIM(kamar.tipe_kamar))
WHERE TRIM(COALESCE(tipe_kamar, '')) != '';

COMMIT;
