/* Sewa dan DP dari hitungan Invoice Generator ke invoice_sewa/invoice_dp + buku baru. */
import type { Client } from '@libsql/client';
import { AkuntansiError, dalamTransaksi } from './posting';
import { cekJadwal, cekUang, saldoTagihan, terbitTagihan, terimaPembayaran, type Cicil } from './tagihan';
import { potongDp, terimaDp } from './titipan';

export interface RawSewa {
  noInv: string; nama: string; email?: string; noKamar: string; tipe: string;
  periodeAwal: string; periodeAkhir: string; lamaSewa: number;
  sewaPerBulan: number; listrikPerBulan: number; dendaPerUnit: number; jumlahDenda: number;
  totalSewa: number; totalListrik: number; totalDenda: number; subtotal: number; diskon: number; pajak: number; grandTotal: number;
}
export type RawDp = Pick<RawSewa, 'noInv' | 'nama' | 'email' | 'noKamar' | 'tipe' | 'subtotal' | 'diskon' | 'pajak' | 'grandTotal'> & { hargaKamar: number };

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };

export async function periodeBerikutnya(db: Client, idPenghuni: string): Promise<string | null> {
  const r = await db.execute({ sql: 'SELECT MAX(periode_akhir) AS mx FROM invoice_sewa WHERE id_penghuni = ? AND void_pada IS NULL', args: [idPenghuni] });
  return r.rows[0].mx == null ? null : String(r.rows[0].mx);
}

export async function terbitSewa(
  db: Client,
  raw: RawSewa,
  p: { idPenghuni: string; oleh: string; tanggal: string; hariIni: string; dp?: string; bayar?: { id: string; kas: number; nominal: number; lampiranId: string; jadwal?: Cicil[] } }
): Promise<{ tagihanId: number; sisa: number }> {
  const tagihanId = await dalamTransaksi(db, async (tx) => {
    const bentrok = await tx.execute({
      sql: 'SELECT no_inv FROM invoice_sewa WHERE id_penghuni = ? AND void_pada IS NULL AND periode_awal < ? AND periode_akhir > ? LIMIT 1',
      args: [p.idPenghuni, raw.periodeAkhir, raw.periodeAwal]
    });
    if (bentrok.rows.length) tolak(`Periode tumpang tindih dengan ${bentrok.rows[0].no_inv}.`);
    // DP hanya memotong sewa pertama (check-in). Perpanjangan bulan berikutnya tidak dipotong DP.
    const sebelumnya = await tx.execute({
      sql: 'SELECT 1 FROM invoice_sewa WHERE id_penghuni = ? AND void_pada IS NULL AND no_inv <> ? LIMIT 1',
      args: [p.idPenghuni, raw.noInv]
    });
    const pertama = !sebelumnya.rows.length;
    if (p.dp && !pertama) tolak('DP hanya untuk tagihan sewa pertama penghuni.');
    // Diperiksa sebelum menerbitkan supaya salah ketik tidak menyisakan tagihan.
    if (p.bayar) {
      await cekUang(tx, p.bayar);
      if (p.bayar.nominal > raw.grandTotal) tolak('Nominal melebihi sisa tagihan.');
    }

    const inv = await tx.execute({
      sql: `INSERT INTO invoice_sewa
            (no_inv, id_penghuni, nama, email, periode_awal, periode_akhir, no_kamar,
             jumlah_bulan, jumlah_denda, harga_sewa, tambahan_listrik, denda, total_sewa, total_listrik,
             total_denda, diskon, pajak, subtotal, grand_total, tipe_kamar, checked)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)`,
      args: [
        raw.noInv, p.idPenghuni, raw.nama, raw.email || null, raw.periodeAwal, raw.periodeAkhir, raw.noKamar,
        raw.lamaSewa, raw.jumlahDenda, raw.sewaPerBulan, raw.listrikPerBulan, raw.dendaPerUnit, raw.totalSewa,
        raw.totalListrik, raw.totalDenda, raw.diskon, raw.pajak, raw.subtotal, raw.grandTotal, raw.tipe
      ]
    });
    const id = await terbitTagihan(tx, {
      nomor: raw.noInv, idPenghuni: p.idPenghuni, noKamar: raw.noKamar, jenis: 'sewa', periodeAwal: raw.periodeAwal,
      jumlahBulan: raw.lamaSewa, sewa: raw.totalSewa, listrik: raw.totalListrik, denda: raw.totalDenda,
      diskon: raw.diskon, pajak: raw.pajak, invoiceSewaId: Number(inv.lastInsertRowid), tanggal: p.tanggal, oleh: p.oleh
    });
    if (p.dp) {
      const r = await tx.execute({
        sql: 'UPDATE invoice_dp SET id_penghuni = ? WHERE no_inv = ? AND void_pada IS NULL AND (id_penghuni IS NULL OR id_penghuni = ?)',
        args: [p.idPenghuni, p.dp, p.idPenghuni]
      });
      if (!r.rowsAffected) tolak('DP tidak ditemukan atau milik penghuni lain.');
    }
    if (pertama) await potongDp(tx, { tagihanId: id, idPenghuni: p.idPenghuni, tanggal: p.tanggal, oleh: p.oleh });
    // Aturan pemilik: tagihan hanya terbit bersama pembayarannya (lunas atau cicilan berjadwal), kecuali DP sudah menutupnya.
    // Diperiksa sesudah DP dipotong dan masih di transaksi ini, jadi yang salah membatalkan penerbitan.
    const sisa = Number((await tx.execute({ sql: 'SELECT sisa FROM akt_tagihan_saldo WHERE tagihan_id = ?', args: [id] })).rows[0].sisa);
    if (sisa > 0) {
      if (!p.bayar) tolak('Isi pembayarannya: tagihan hanya dibuat bersama pembayaran.');
      else if (p.bayar.jadwal) cekJadwal(p.bayar.jadwal, sisa, p.bayar.nominal, p.tanggal);
      else if (p.bayar.nominal < sisa) tolak('Pembayaran sebagian harus disertai jadwal cicilan.');
    }
    return id;
  });

  let sisa = (await saldoTagihan(db, { idPenghuni: p.idPenghuni })).find((t) => t.id === tagihanId)!.sisa;
  // DP bisa sudah menutup sebagian, jadi uang yang diterima dibatasi sisanya.
  if (p.bayar && sisa > 0) {
    const nominal = Math.min(p.bayar.nominal, sisa);
    sisa = (await terimaPembayaran(db, { ...p.bayar, nominal, tagihanId, tanggal: p.tanggal, oleh: p.oleh, hariIni: p.hariIni })).sisa;
  }
  return { tagihanId, sisa };
}

export async function catatDp(db: Client, raw: RawDp, p: { oleh: string; tanggal: string; kas: number; lampiranId: string }): Promise<void> {
  await dalamTransaksi(db, async (tx) => {
    const ada = await tx.execute({ sql: 'SELECT 1 FROM invoice_dp WHERE no_inv = ?', args: [raw.noInv] });
    if (ada.rows.length) tolak(`Nomor ${raw.noInv} sudah dipakai.`);
    await tx.execute({
      sql: `INSERT INTO invoice_dp
            (no_inv, nama, email, tanggal_pembayaran, no_kamar, tipe_kamar, jumlah, harga_kamar, subtotal, pajak, diskon, grand_total, checked)
            VALUES (?,?,?,?,?,?,1,?,?,?,?,?,0)`,
      args: [raw.noInv, raw.nama, raw.email || null, p.tanggal, raw.noKamar, raw.tipe, raw.hargaKamar, raw.subtotal, raw.pajak, raw.diskon, raw.grandTotal]
    });
    await terimaDp(tx, { noInv: raw.noInv, noKamar: raw.noKamar, kas: p.kas, nominal: raw.grandTotal, tanggal: p.tanggal, lampiranId: p.lampiranId, oleh: p.oleh });
  });
}
