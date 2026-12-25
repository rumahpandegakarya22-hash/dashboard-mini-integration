BEGIN;

-- Tempat & tanggal lahir diisi di form booking; dipakai untuk perjanjian sewa.
ALTER TABLE booking ADD COLUMN tempat_lahir TEXT;
ALTER TABLE booking ADD COLUMN tanggal_lahir TEXT;
ALTER TABLE occupancy_history ADD COLUMN tempat_lahir TEXT;
ALTER TABLE occupancy_history ADD COLUMN tanggal_lahir TEXT;

COMMIT;
