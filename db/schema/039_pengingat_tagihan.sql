-- Pengingat jatuh tempo di Mini App.
-- Log anti-dobel pesan Telegram: satu baris per penghuni, tanggal jatuh tempo, dan tahap.
CREATE TABLE IF NOT EXISTS tagihan_pengingat_log (
  id_penghuni  TEXT NOT NULL,
  jatuh_tempo  TEXT NOT NULL,
  tahap        TEXT NOT NULL,
  dikirim_pada TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (id_penghuni, jatuh_tempo, tahap)
);
