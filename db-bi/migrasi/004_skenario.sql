CREATE TABLE skenario (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  template     TEXT NOT NULL,
  location_key INTEGER REFERENCES dim_location(location_key),
  nama         TEXT NOT NULL,
  input        TEXT NOT NULL,
  versi        INTEGER NOT NULL DEFAULT 1,
  dibuat_oleh  TEXT NOT NULL,
  diubah_oleh  TEXT NOT NULL,
  dibuat_pada  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  diubah_pada  TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  dihapus_pada TEXT,
  sumber_ref   TEXT UNIQUE,
  label        TEXT NOT NULL DEFAULT 'scenario' CHECK (label = 'scenario')
);
CREATE INDEX idx_skenario_aktif ON skenario (template, dihapus_pada, diubah_pada);

CREATE TABLE skenario_hasil (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  skenario_id  INTEGER NOT NULL REFERENCES skenario(id),
  versi        INTEGER NOT NULL,
  hasil        TEXT NOT NULL,
  dihitung_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
