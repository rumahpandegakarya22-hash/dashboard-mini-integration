-- Fase 5: jejak akses berkas dan jejak penerapan hak data pribadi.
CREATE TABLE IF NOT EXISTS log_akses_berkas (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  username TEXT,
  role     TEXT,
  file_id  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_log_akses_berkas_ts ON log_akses_berkas (ts);

CREATE TABLE IF NOT EXISTS log_hak_data (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  id_penghuni TEXT NOT NULL,
  tindakan    TEXT NOT NULL CHECK (tindakan IN ('ekspor', 'anonimkan')),
  oleh        TEXT
);
