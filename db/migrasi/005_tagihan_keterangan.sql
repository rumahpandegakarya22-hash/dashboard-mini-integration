-- Isi tagihan di luar sewa dan jadwal cicilan.
ALTER TABLE akt_tagihan ADD COLUMN keterangan TEXT;

-- Rencana cicilan yang disepakati saat input pertama.
CREATE TABLE akt_jadwal_cicilan (
  tagihan_id  INTEGER NOT NULL REFERENCES akt_tagihan(id),
  ke          INTEGER NOT NULL,
  nominal     INTEGER NOT NULL CHECK (nominal > 0),
  jatuh_tempo TEXT NOT NULL,
  PRIMARY KEY (tagihan_id, ke)
);

-- Teman Rara membaca jatuh tempo cicilan lewat view ini.
-- Cicilan ke-k belum lunas selama sisa tagihan masih melebihi jumlah cicilan sesudahnya,
-- jadi potongan DP dan pembatalan kwitansi ikut terhitung tanpa status yang disimpan.
DROP VIEW akt_tagihan_saldo;
CREATE VIEW akt_tagihan_saldo AS
WITH s AS (
  SELECT t.id AS tagihan_id, t.nomor, t.id_penghuni, t.jenis, t.invoice_sewa_id, t.periode_akhir,
         t.void_pada, t.total, COALESCE(SUM(a.nominal), 0) AS dibayar,
         t.total - COALESCE(SUM(a.nominal), 0) AS sisa
  FROM akt_tagihan t
  LEFT JOIN akt_alokasi a ON a.tagihan_id = t.id
    AND NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = a.transaksi_id)
  GROUP BY t.id
),
berikut AS (
  SELECT s.tagihan_id, (
    SELECT j.ke FROM akt_jadwal_cicilan j WHERE j.tagihan_id = s.tagihan_id
      AND s.sisa > (SELECT COALESCE(SUM(l.nominal), 0) FROM akt_jadwal_cicilan l WHERE l.tagihan_id = j.tagihan_id AND l.ke > j.ke)
    ORDER BY j.ke LIMIT 1) AS ke
  FROM s
)
SELECT s.tagihan_id, s.nomor, s.id_penghuni, s.jenis, s.invoice_sewa_id, s.periode_akhir,
       s.void_pada, s.total, s.dibayar, s.sisa,
       CASE WHEN s.sisa > 0 THEN j.jatuh_tempo END AS jatuh_tempo_cicilan,
       CASE WHEN s.sisa > 0 AND j.ke IS NOT NULL
            THEN s.sisa - (SELECT COALESCE(SUM(l.nominal), 0) FROM akt_jadwal_cicilan l WHERE l.tagihan_id = s.tagihan_id AND l.ke > j.ke) END AS nominal_cicilan
FROM s
JOIN berikut b ON b.tagihan_id = s.tagihan_id
LEFT JOIN akt_jadwal_cicilan j ON j.tagihan_id = s.tagihan_id AND j.ke = b.ke;

-- Pembayaran per tagihan yang masih berlaku: rincian cicilan di invoice, Ops, dan Teman Rara.
CREATE VIEW akt_cicilan AS
SELECT a.id, a.tagihan_id, g.nomor, g.id_penghuni, g.invoice_sewa_id, x.jenis, x.tanggal, a.nominal
FROM akt_alokasi a
JOIN akt_transaksi x ON x.id = a.transaksi_id
JOIN akt_tagihan g ON g.id = a.tagihan_id
WHERE NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = a.transaksi_id);
