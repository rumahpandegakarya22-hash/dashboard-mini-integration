-- Keputusan Owner atas work order yang ditujukan kepadanya.
ALTER TABLE work_orders ADD COLUMN keputusan TEXT CHECK(keputusan IN ('Disetujui','Ditolak'));
ALTER TABLE work_orders ADD COLUMN alasan_keputusan TEXT;
