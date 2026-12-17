CREATE TABLE dim_date (
  date_key          INTEGER PRIMARY KEY,
  date              TEXT NOT NULL UNIQUE,
  day               INTEGER NOT NULL,
  week              INTEGER NOT NULL,
  month             INTEGER NOT NULL,
  quarter           INTEGER NOT NULL,
  year              INTEGER NOT NULL,
  is_weekend        INTEGER NOT NULL DEFAULT 0,
  is_holiday        INTEGER NOT NULL DEFAULT 0,
  periode_akademik  TEXT
);

CREATE TABLE dim_location (
  location_key         INTEGER PRIMARY KEY,
  location_id          TEXT NOT NULL UNIQUE,
  nama                 TEXT NOT NULL,
  area                 TEXT,
  industri             TEXT NOT NULL DEFAULT 'kost',
  status               TEXT NOT NULL CHECK (status IN ('operasional','rencana')),
  start_operation_date TEXT
);

CREATE TABLE dim_room (
  room_key          INTEGER PRIMARY KEY AUTOINCREMENT,
  location_key      INTEGER NOT NULL REFERENCES dim_location(location_key),
  room_id           TEXT NOT NULL,
  room_type         TEXT,
  area_m2           REAL,
  facility_category TEXT,
  rentable_flag     INTEGER NOT NULL DEFAULT 1 CHECK (rentable_flag IN (0,1)),
  valid_from        TEXT NOT NULL,
  valid_to          TEXT,
  UNIQUE (location_key, room_id, valid_from)
);

CREATE TABLE harga_kamar_riwayat (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  tipe_kamar   TEXT NOT NULL,
  tier         TEXT NOT NULL CHECK (tier IN ('1','2','3','6','9','12')),
  nominal      INTEGER NOT NULL,
  valid_from   TEXT NOT NULL,
  valid_to     TEXT,
  asal         TEXT NOT NULL CHECK (asal IN ('log','snapshot','rekonstruksi_invoice','rekonstruksi_booking','manual')),
  keyakinan    TEXT NOT NULL CHECK (keyakinan IN ('tinggi','sedang','rendah')),
  UNIQUE (location_key, tipe_kamar, tier, valid_from, asal)
);

CREATE TABLE peristiwa_harga (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  tanggal      TEXT NOT NULL,
  jenis        TEXT NOT NULL,
  catatan      TEXT NOT NULL
);

CREATE TABLE dim_tenant (
  tenant_key         INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_hash        TEXT NOT NULL UNIQUE,
  customer_segment   TEXT,
  acquisition_source TEXT,
  valid_from         TEXT,
  valid_to           TEXT
);

CREATE TABLE dim_account (
  account_key                  INTEGER PRIMARY KEY AUTOINCREMENT,
  account_code                 INTEGER NOT NULL UNIQUE,
  account_name                 TEXT NOT NULL,
  account_group                TEXT NOT NULL,
  financial_statement_category TEXT,
  capex_opex                   TEXT CHECK (capex_opex IN ('CAPEX','OPEX'))
);
