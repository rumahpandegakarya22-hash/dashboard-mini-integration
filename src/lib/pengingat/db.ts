/* Pembacaan data pengingat. Client dioper sebagai argumen supaya bisa diuji dengan database lokal. */
import type { Client } from '@libsql/client';
import type { BarisTagihan } from './tagihan';
import { KUNCI_REKENING, bacaNilaiRekening, type Rekening } from './rekening';
import { bukuBaru } from '../laporan/sumber';

/**
 * Jatuh tempo penghuni aktif = periode_akhir terakhir dari invoice yang sudah dibayar dan tidak void.
 * Invoice baru dibuat saat pembayaran dicatat, jadi "belum bayar" berarti periode terakhir sudah habis.
 */
export async function bacaTagihan(db: Client): Promise<BarisTagihan[]> {
  // Buku baru: periode sesudah jatuh tempo bisa sudah ditagih dan baru dicicil.
  const sisa = bukuBaru()
    ? `, (SELECT SUM(s.sisa) FROM akt_tagihan_saldo s WHERE s.id_penghuni = a.id_penghuni AND s.jenis = 'sewa'
          AND s.void_pada IS NULL AND s.dibayar > 0 AND s.sisa > 0 AND s.periode_akhir > date(i.periode_akhir)) AS sisa`
    : '';
  const rs = await db.execute(`
    SELECT a.id_penghuni, a.nama_lengkap, a.nama_panggilan, a.no_kamar, a.no_hp,
           COALESCE(NULLIF(k.tipe_kamar, ''), i.tipe_kamar) AS tipe,
           date(i.periode_akhir) AS jatuh_tempo, i.jumlah_bulan${sisa}
    FROM active_tenant a
    JOIN invoice_sewa i ON i.id = (
      SELECT id FROM invoice_sewa
      WHERE id_penghuni = a.id_penghuni AND void_pada IS NULL
        AND COALESCE(tanggal_pembayaran, '') != '' AND date(periode_akhir) IS NOT NULL
      ORDER BY date(periode_akhir) DESC, id DESC LIMIT 1
    )
    LEFT JOIN kamar k ON k.id_kamar = a.kamar_id`);
  const sewa: BarisTagihan[] = rs.rows.map((r) => ({
    idPenghuni: String(r.id_penghuni),
    nama: String(r.nama_lengkap ?? ''),
    panggilan: String(r.nama_panggilan ?? '').trim(),
    noKamar: String(r.no_kamar ?? ''),
    tipe: String(r.tipe ?? ''),
    noHp: String(r.no_hp ?? ''),
    jatuhTempo: String(r.jatuh_tempo),
    bulan: Number(r.jumlah_bulan) > 0 ? Number(r.jumlah_bulan) : 1,
    ...(Number(r.sisa) > 0 ? { sisa: Number(r.sisa) } : {})
  }));
  if (!bukuBaru()) return sewa;

  // Tagihan yang dicicil punya jatuh temponya sendiri, apa pun jenisnya.
  const c = await db.execute(`
    SELECT a.id_penghuni, a.nama_lengkap, a.nama_panggilan, a.no_kamar, a.no_hp, k.tipe_kamar AS tipe,
           s.nomor, s.sisa, s.jenis, s.periode_akhir, s.jatuh_tempo_cicilan AS jatuh_tempo, s.nominal_cicilan
    FROM active_tenant a
    JOIN akt_tagihan_saldo s ON s.id_penghuni = a.id_penghuni
    LEFT JOIN kamar k ON k.id_kamar = a.kamar_id
    WHERE s.void_pada IS NULL AND s.sisa > 0 AND date(s.jatuh_tempo_cicilan) IS NOT NULL`);
  const cicilan: BarisTagihan[] = c.rows.map((r) => ({
    idPenghuni: String(r.id_penghuni),
    nama: String(r.nama_lengkap ?? ''),
    panggilan: String(r.nama_panggilan ?? '').trim(),
    noKamar: String(r.no_kamar ?? ''),
    tipe: String(r.tipe ?? ''),
    noHp: String(r.no_hp ?? ''),
    jatuhTempo: String(r.jatuh_tempo),
    bulan: 1,
    sisa: Number(r.sisa),
    cicilan: String(r.nomor),
    ...(Number(r.nominal_cicilan) > 0 ? { nominalCicilan: Number(r.nominal_cicilan) } : {})
  }));
  // Periode sewa berikutnya yang sedang dicicil ditagih lewat jadwal cicilannya, bukan sebagai sewa yang habis.
  const dicicil = c.rows.filter((r) => r.jenis === 'sewa');
  return [
    ...sewa.filter((b) => !dicicil.some((r) => String(r.id_penghuni) === b.idPenghuni && String(r.periode_akhir) > b.jatuhTempo)),
    ...cicilan
  ];
}

/** Selalu baca dari DB: cache memori per instance serverless bisa menyajikan rekening lama. */
export async function bacaRekening(db: Client): Promise<{ rekening: Rekening | null; olehSiapa: string | null; kapan: string | null }> {
  const rs = await db.execute({ sql: 'SELECT value, updated_by, updated_at FROM app_config WHERE key = ?', args: [KUNCI_REKENING] });
  const r = rs.rows[0];
  return {
    rekening: bacaNilaiRekening(r ? String(r.value) : null),
    olehSiapa: r?.updated_by ? String(r.updated_by) : null,
    kapan: r?.updated_at ? String(r.updated_at) : null
  };
}
