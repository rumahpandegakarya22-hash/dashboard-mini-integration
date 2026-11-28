-- Sistem poin pelanggaran (tahap 1: aturan). Spec: docs/superpowers/specs/2026-11-28-sistem-poin-pelanggaran-design.md
-- Aman dijalankan ulang: isian memakai INSERT OR IGNORE (angka yang sudah diubah Owner tidak tertimpa),
-- dan tangga sanksi hanya diisi sekali (tanda 'seed_040_tangga'), jadi tingkat yang dihapus tidak muncul lagi.
-- Teks isian tidak boleh memuat titik koma (scripts/apply-schema.ts memecah statement di sana).

CREATE TABLE IF NOT EXISTS aturan_pelanggaran (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kode           TEXT NOT NULL UNIQUE,
  nama           TEXT NOT NULL,
  kelompok       TEXT NOT NULL CHECK (kelompok IN ('ringan', 'sedang', 'berat')),
  poin           INTEGER NOT NULL DEFAULT 0 CHECK (poin >= 0),
  bukti          TEXT NOT NULL DEFAULT '',
  denda_satuan   INTEGER NOT NULL DEFAULT 0,
  satuan         TEXT,
  surat_langsung INTEGER,
  batas_ulang    INTEGER,
  aktif          INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1))
);

CREATE TABLE IF NOT EXISTS tangga_sanksi (
  ambang      INTEGER PRIMARY KEY CHECK (ambang > 0),
  nama        TEXT NOT NULL,
  denda       INTEGER NOT NULL DEFAULT 0,
  tindakan    TEXT NOT NULL DEFAULT '',
  pesan       TEXT NOT NULL DEFAULT '',
  akhiri_sewa INTEGER NOT NULL DEFAULT 0 CHECK (akhiri_sewa IN (0, 1))
);

-- ambang wajib NOT NULL (0 untuk denda per satuan): SQLite menganggap NULL selalu berbeda,
-- sehingga tanpa ini denda per satuan bisa tertagih dua kali.
CREATE TABLE IF NOT EXISTS sanksi_penghuni (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  id_penghuni    TEXT NOT NULL REFERENCES occupancy_history (id_penghuni),
  pelanggaran_id INTEGER NOT NULL REFERENCES pelanggaran_peraturan (id),
  jenis          TEXT NOT NULL CHECK (jenis IN ('tangga', 'langsung', 'satuan')),
  ambang         INTEGER NOT NULL DEFAULT 0,
  nama           TEXT NOT NULL,
  denda          INTEGER NOT NULL DEFAULT 0,
  jatuh_tempo    TEXT,
  status         TEXT NOT NULL DEFAULT 'belum_dilaksanakan' CHECK (status IN ('belum_dilaksanakan', 'selesai', 'dibatalkan')),
  dibayar_pada   TEXT,
  jurnal_id      INTEGER,
  UNIQUE (pelanggaran_id, jenis, ambang)
);
CREATE INDEX IF NOT EXISTS idx_sanksi_penghuni ON sanksi_penghuni (id_penghuni, status);

ALTER TABLE pelanggaran_peraturan ADD COLUMN aturan_id INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN kode TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN poin INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN poin_eskalasi INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN jendela_eskalasi_hari INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN jumlah_satuan INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN denda_satuan INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN masa_hangus_hari INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN hari_bersih INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN poin_turun INTEGER;
ALTER TABLE pelanggaran_peraturan ADD COLUMN jam TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN area TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN bukti_url TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN saksi TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN diberitahu_pada TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN keberatan_pada TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN keberatan_alasan TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN status TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN diputus_oleh TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN diputus_pada TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN void_pada TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN void_oleh TEXT;
ALTER TABLE pelanggaran_peraturan ADD COLUMN void_alasan TEXT;

INSERT OR IGNORE INTO app_config (key, value) VALUES
  ('poin_masa_hangus_hari', '90'),
  ('poin_hari_bersih', '30'),
  ('poin_turun', '1'),
  ('poin_jendela_eskalasi_hari', '7'),
  ('poin_eskalasi', '1'),
  ('poin_jam_pemberitahuan', '24'),
  ('poin_jam_keberatan', '48'),
  ('poin_jam_keputusan', '48'),
  ('poin_hari_bayar_denda', '7'),
  ('poin_berlaku_sejak', '');

INSERT OR IGNORE INTO aturan_pelanggaran (kode, nama, kelompok, poin, bukti) VALUES
  ('R1', 'Alat makan/masak tidak dicuci setelah dipakai', 'ringan', 1, 'Foto dan/atau bukti CCTV'),
  ('R2', 'Rambut rontok tidak dibuang ke tong sampah setelah mandi di KM umum', 'ringan', 1, 'Tertangkap tangan staff, atau foto + saksi'),
  ('R3', 'Sampah pribadi/sisa makanan tidak dibuang', 'ringan', 1, 'Foto atau CCTV area umum'),
  ('R4', 'Bahan makanan kedaluwarsa atau berjamur di kulkas/rak', 'ringan', 1, 'Foto dan/atau bukti CCTV'),
  ('R5', 'Barang pribadi tanpa label di area umum lebih dari 24 jam', 'ringan', 1, 'Foto'),
  ('R6', 'Peralatan umum tidak dikembalikan ke tempatnya', 'ringan', 1, 'Foto dan/atau bukti CCTV'),
  ('S1', 'Memakai alat/bahan milik penghuni lain tanpa izin', 'sedang', 2, 'Foto dan/atau bukti CCTV dan/atau laporan pemilik + bukti chat'),
  ('S2', 'Kompor/alat listrik menyala tanpa pengawasan', 'sedang', 2, 'Foto dan/atau bukti CCTV'),
  ('S3', 'Tidak mengunci gerbang pukul 22.00–06.00', 'sedang', 2, 'Foto dan/atau bukti CCTV'),
  ('S4', 'Tidak membersihkan kotoran besar akibat ulah sendiri', 'sedang', 2, 'Foto dan/atau bukti CCTV'),
  ('S5', 'Kebisingan setelah pukul 22.00 setelah 1x pengingat', 'sedang', 2, 'Laporan minimal 2 penghuni berbeda atau temuan staff');

INSERT OR IGNORE INTO aturan_pelanggaran (kode, nama, kelompok, poin, bukti, denda_satuan, satuan, surat_langsung, batas_ulang) VALUES
  ('B1', 'Teman menginap', 'berat', 0, 'Bukti sesuai prosedur penegakan', 300000, 'malam', NULL, 3),
  ('B2', 'Menyewakan kembali kamar', 'berat', 0, 'Bukti sesuai prosedur penegakan', 0, NULL, 3, 1),
  ('B3', 'Meminjamkan kunci gerbang/akses tanpa izin', 'berat', 1, 'Bukti sesuai prosedur penegakan', 0, NULL, 3, 2),
  ('B4', 'Merusak fasilitas (ganti rugi diisi manual)', 'berat', 0, 'Bukti sesuai prosedur penegakan', 1, 'rupiah', NULL, 2),
  ('B5', 'Membawa minuman keras', 'berat', 3, 'Bukti sesuai prosedur penegakan', 0, NULL, 3, 2),
  ('B6', 'Membawa lawan jenis ke kamar tanpa pendampingan atau izin', 'berat', 4, 'Bukti sesuai prosedur penegakan', 0, NULL, NULL, NULL),
  ('B7', 'Narkoba atau senjata tajam tidak sesuai fungsi', 'berat', 0, 'Bukti sesuai prosedur penegakan', 0, NULL, NULL, 1),
  ('B8', 'Mencuri barang milik orang lain (ganti rugi diisi manual)', 'berat', 0, 'Bukti sesuai prosedur penegakan', 1, 'rupiah', NULL, 1),
  ('B9', 'Merusak/menutupi CCTV, memalsukan bukti, mengintimidasi pelapor', 'berat', 4, 'Bukti sesuai prosedur penegakan', 0, NULL, NULL, 2),
  ('B10', 'Kekerasan atau pelecehan terhadap penghuni/staff', 'berat', 0, 'Bukti sesuai prosedur penegakan', 0, NULL, NULL, 1);

WITH isi (ambang, nama, denda, tindakan, pesan, akhiri_sewa) AS (VALUES
  (1, 'Pengingat via chat', 0, 'Pengingat edukatif', 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran} ({poin} poin). Total poin aktif {total}. Tindak lanjut: {sanksi}. Terima kasih sudah ikut menjaga kenyamanan bersama.', 0),
  (2, 'Pengingat tahap II via chat', 0, 'Sertakan bukti dan kode pelanggaran', 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran} ({poin} poin). Total poin aktif {total}. Tindak lanjut: {sanksi}. Bukti kami lampirkan.', 0),
  (3, 'SP I + bertanggung jawab atas kesalahan', 0, 'Bertanggung jawab atas kesalahan', 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran} ({poin} poin). Total poin aktif {total}. Tindak lanjut: {sanksi}.', 0),
  (4, 'SP II', 100000, 'Beri tahu sisa 2 poin menuju usulan pengakhiran sewa', 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran} ({poin} poin). Total poin aktif {total}. Tindak lanjut: {sanksi}. Denda {denda}. Sisa 2 poin menuju usulan pengakhiran sewa.', 0),
  (5, 'SP III (final) + klarifikasi + komitmen tambahan', 0, 'Klarifikasi ke pengelola dan penambahan komitmen perjanjian', 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran} ({poin} poin). Total poin aktif {total}. Tindak lanjut: {sanksi}. Mohon jadwalkan klarifikasi dengan pengelola.', 0),
  (6, 'Usulan pengakhiran sewa', 0, 'Owner memutuskan pengakhiran sewa', 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran} ({poin} poin). Total poin aktif {total}. Pengelola akan menghubungi untuk membahas kelanjutan sewa.', 1)
)
INSERT OR IGNORE INTO tangga_sanksi (ambang, nama, denda, tindakan, pesan, akhiri_sewa)
SELECT * FROM isi WHERE NOT EXISTS (SELECT 1 FROM app_config WHERE key = 'seed_040_tangga');

INSERT OR IGNORE INTO app_config (key, value) VALUES ('seed_040_tangga', '1');
