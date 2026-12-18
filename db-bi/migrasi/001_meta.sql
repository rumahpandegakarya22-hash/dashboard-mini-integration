CREATE TABLE etl_source (
  id           INTEGER PRIMARY KEY,
  nama         TEXT NOT NULL,
  env_url      TEXT NOT NULL,
  env_token    TEXT NOT NULL,
  location_key INTEGER NOT NULL,
  aktif        INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0,1))
);

CREATE TABLE etl_run (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  sumber_id INTEGER NOT NULL REFERENCES etl_source(id),
  langkah   TEXT NOT NULL,
  mulai     TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  selesai   TEXT,
  masuk     INTEGER NOT NULL DEFAULT 0,
  gagal     INTEGER NOT NULL DEFAULT 0,
  status    TEXT NOT NULL DEFAULT 'jalan' CHECK (status IN ('jalan','ok','gagal','berhenti')),
  pesan     TEXT
);

CREATE TABLE dq_check (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  etl_run_id INTEGER NOT NULL REFERENCES etl_run(id),
  nama       TEXT NOT NULL,
  lulus      INTEGER NOT NULL CHECK (lulus IN (0,1)),
  detail     TEXT
);

CREATE TABLE kpi_definition (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  kode         TEXT NOT NULL,
  nama         TEXT NOT NULL,
  rumus        TEXT NOT NULL,
  satuan       TEXT,
  versi        INTEGER NOT NULL DEFAULT 1,
  berlaku_dari TEXT NOT NULL,
  UNIQUE (kode, versi)
);
