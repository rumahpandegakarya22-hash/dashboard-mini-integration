-- Pendapatan akrual dan kewajiban jatuh tempo: bahan NOI, RevPAR, collection rate, dan piutang di agg_bulanan.
CREATE TABLE fact_revenue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_key INTEGER NOT NULL,
  account_key INTEGER,
  amount INTEGER NOT NULL,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);

CREATE TABLE fact_billing (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_key INTEGER,
  room_key INTEGER,
  due_date_key INTEGER NOT NULL,
  invoice_ref TEXT,
  amount INTEGER NOT NULL,
  location_key INTEGER NOT NULL REFERENCES dim_location(location_key),
  label        TEXT NOT NULL DEFAULT 'actual' CHECK (label IN ('actual','forecast','scenario','target')),
  sumber       TEXT NOT NULL DEFAULT 'etl' CHECK (sumber IN ('etl','manual')),
  etl_run_id   INTEGER,
  sumber_id    INTEGER,
  ref          TEXT,
  UNIQUE (sumber_id, ref)
);
