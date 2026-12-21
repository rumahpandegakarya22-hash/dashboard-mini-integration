BEGIN;

-- Detail tipe kamar: ukuran, kasur, spesifikasi, catatan.
-- spesifikasi disimpan sebagai JSON array (teks).
ALTER TABLE tipe_kamar ADD COLUMN ukuran TEXT;
ALTER TABLE tipe_kamar ADD COLUMN kasur TEXT;
ALTER TABLE tipe_kamar ADD COLUMN spesifikasi TEXT;
ALTER TABLE tipe_kamar ADD COLUMN catatan TEXT;

COMMIT;
