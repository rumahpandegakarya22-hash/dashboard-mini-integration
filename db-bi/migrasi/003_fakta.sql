CREATE TABLE fact_occupancy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_key INTEGER NOT NULL,
  room_key INTEGER NOT NULL,
  available_flag INTEGER NOT NULL DEFAULT 0,
  occupied_flag INTEGER NOT NULL DEFAULT 0,
  bentrok INTEGER NOT NULL DEFAULT 0,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE fact_rentals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_key INTEGER,
  room_key INTEGER,
  rental_start_date TEXT,
  rental_end_date TEXT,
  contracted_rent INTEGER,
  discount INTEGER DEFAULT 0,
  net_rent INTEGER,
  rental_status TEXT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE fact_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_key INTEGER,
  room_key INTEGER,
  payment_date_key INTEGER,
  due_date_key INTEGER,
  invoice_ref TEXT,
  payment_amount INTEGER,
  payment_status TEXT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE fact_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_key INTEGER NOT NULL,
  account_key INTEGER,
  amount INTEGER NOT NULL,
  capex_opex_flag TEXT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE fact_maintenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_date_key INTEGER,
  completion_date_key INTEGER,
  room_key INTEGER,
  issue_category TEXT,
  repair_cost INTEGER,
  resolution_hours REAL,
  status TEXT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE fact_market (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  observation_date_key INTEGER,
  area TEXT,
  competitor_name TEXT,
  room_type TEXT,
  advertised_price INTEGER,
  facilities TEXT,
  availability_status TEXT,
  source TEXT,
  source_url TEXT,
  confidence_level TEXT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE fact_funnel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal TEXT,
  tahap TEXT NOT NULL CHECK (tahap IN ('lead','survey','booking','batal','waiting')),
  tipe_kamar TEXT,
  budget INTEGER,
  harga_berlaku INTEGER,
  alasan_batal TEXT,
  sumber_lead TEXT,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE agg_bulanan (
  location_key         INTEGER NOT NULL REFERENCES dim_location(location_key),
  bulan                TEXT NOT NULL,
  pendapatan           INTEGER NOT NULL DEFAULT 0,
  beban_opex           INTEGER NOT NULL DEFAULT 0,
  capex                INTEGER NOT NULL DEFAULT 0,
  noi                  INTEGER NOT NULL DEFAULT 0,
  available_room_days  INTEGER NOT NULL DEFAULT 0,
  occupied_room_days   INTEGER NOT NULL DEFAULT 0,
  okupansi_pct         REAL,
  revpar               REAL,
  collection_rate      REAL,
  piutang              INTEGER NOT NULL DEFAULT 0,
  label                TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  PRIMARY KEY (location_key, bulan)
);
