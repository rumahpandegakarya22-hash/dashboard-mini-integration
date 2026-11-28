-- Sistem poin pelanggaran, tahap 2 (pencatatan dan tindak lanjut). Aman dijalankan ulang:
-- apply-schema.ts melewati error "duplicate column name".

-- Salinan surat langsung dari aturan saat dicatat, supaya perubahan aturan tidak mengubah catatan lama.
ALTER TABLE pelanggaran_peraturan ADD COLUMN surat_langsung INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN berlaku_pada TEXT;
-- Salinan tangga sanksi (JSON) saat catatan berlaku: mengubah tangga tidak mengubah riwayat.
ALTER TABLE pelanggaran_peraturan ADD COLUMN tangga_salinan TEXT;
-- 1 = Owner sudah meninjau sanksi yang tidak lagi cocok dengan riwayat dan memilih mempertahankannya.
ALTER TABLE sanksi_penghuni ADD COLUMN dipertahankan INTEGER NOT NULL DEFAULT 0;
