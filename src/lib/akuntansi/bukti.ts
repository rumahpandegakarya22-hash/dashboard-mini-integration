/* Bukti bayar unggahan penghuni → pembayaran tagihan invoice-nya (buku baru). */
import type { Client } from '@libsql/client';
import { AkuntansiError } from './posting';
import { terimaPembayaran, type Cicil } from './tagihan';

export async function bayarDariBukti(
  db: Client,
  p: { idBukti: string; akun: string; nominal?: number; jadwal?: Cicil[]; oleh: string; hariIni: string }
): Promise<{ pesan: string; noInv?: string; transaksiId?: string }> {
  const b = (await db.execute({
    sql: `SELECT p.invoice_dp_id, p.file_url, date(p.created_at) AS tanggal, t.tagihan_id, t.nomor, t.sisa
          FROM tr_payment_proof p
          LEFT JOIN akt_tagihan_saldo t ON t.invoice_sewa_id = p.invoice_sewa_id AND t.void_pada IS NULL
          WHERE p.id = ?`,
    args: [p.idBukti]
  })).rows[0];
  if (!b) throw new AkuntansiError('INVALID', 'Bukti tidak ditemukan.');
  if (b.tagihan_id == null) {
    return { pesan: b.invoice_dp_id != null ? 'DP sudah dicatat di menu Tagihan.' : 'Invoice bukti ini tidak punya tagihan — catat lewat menu Tagihan.' };
  }
  const id = `BUKTI-${p.idBukti}`;
  const lama = await db.execute({ sql: 'SELECT 1 FROM akt_alokasi WHERE transaksi_id = ?', args: [id] });
  if (lama.rows.length || Number(b.sisa) === 0) return { pesan: 'Pembayaran sudah pernah dicatat (cek menu Tagihan).' };

  const kas = (await db.execute({ sql: 'SELECT kode FROM akt_akun WHERE nama = ? AND kas_bank = 1 AND aktif = 1', args: [p.akun] })).rows[0];
  if (!kas) throw new AkuntansiError('INVALID', 'Pilih akun kas atau bank.');
  const nominal = p.nominal ?? Number(b.sisa);
  const r = await terimaPembayaran(db, {
    id, tagihanId: Number(b.tagihan_id), kas: Number(kas.kode), nominal,
    tanggal: b.tanggal && String(b.tanggal) < p.hariIni ? String(b.tanggal) : p.hariIni,
    lampiranId: String(b.file_url), oleh: p.oleh, hariIni: p.hariIni, jadwal: p.jadwal
  });
  return {
    pesan: `Pembayaran ${b.nomor} tercatat${r.sisa ? `, sisa Rp${r.sisa.toLocaleString('id-ID')}` : ', invoice lunas'}.`,
    noInv: String(b.nomor),
    transaksiId: id
  };
}
