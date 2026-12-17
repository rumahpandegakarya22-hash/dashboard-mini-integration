-- Pendapatan sewa per bulan, bahan dekomposisi pertumbuhan (volume vs tarif).
ALTER TABLE agg_bulanan ADD COLUMN pendapatan_sewa INTEGER NOT NULL DEFAULT 0;
