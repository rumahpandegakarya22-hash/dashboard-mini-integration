/* Uang titipan penghuni: DP (2004) dan deposit jaminan (2005). */
import type { Client, Transaction } from '@libsql/client';
import { AkuntansiError, dalamTransaksi, tulisTransaksi } from './posting';
import { alokasikan, cekUang, saldoTagihan, terbitTagihan } from './tagihan';

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };
const BELUM_DIBALIK = 'NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = j.transaksi_id)';
interface Uang { kas: number; nominal: number; tanggal: string; lampiranId: string; oleh: string }

export async function terimaDp(tx: Transaction, p: Uang & { noInv: string; noKamar: string }): Promise<void> {
  await cekUang(tx, p);
  const inv = await tx.execute({ sql: 'SELECT id_penghuni FROM invoice_dp WHERE no_inv = ?', args: [p.noInv] });
  const baru = await tulisTransaksi(tx, {
    id: `DP-${p.noInv}`, tanggal: p.tanggal, jenis: 'dp', oleh: p.oleh, lampiranId: p.lampiranId,
    idPenghuni: (inv.rows[0]?.id_penghuni as string | null) ?? null,
    keterangan: `Terima DP ${p.noInv} kamar ${p.noKamar}`,
    baris: [{ akun: p.kas, debit: p.nominal, kredit: 0 }, { akun: 2004, debit: 0, kredit: p.nominal }]
  });
  if (!baru) tolak('DP invoice ini sudah dicatat.');
}

async function sisaDp(tx: Transaction, noInv: string): Promise<number> {
  const awalan = `DPPAKAI-${noInv}#`;
  const r = await tx.execute({
    sql: `SELECT COALESCE((SELECT SUM(j.kredit) FROM akt_jurnal j WHERE j.transaksi_id = ? AND j.akun_kode = 2004 AND ${BELUM_DIBALIK}), 0)
               + COALESCE((SELECT d.grand_total FROM invoice_dp d WHERE d.no_inv = ? AND EXISTS (SELECT 1 FROM akt_transaksi h WHERE h.id = ?)), 0)
               - COALESCE((SELECT SUM(j.nominal) FROM akt_alokasi j WHERE substr(j.transaksi_id, 1, ?) = ? AND ${BELUM_DIBALIK}), 0) AS sisa`,
    args: [`DP-${noInv}`, noInv, `DPLAMA-${noInv}`, awalan.length, awalan]
  });
  return Number(r.rows[0].sisa);
}

export async function potongDp(tx: Transaction, p: { tagihanId: number; idPenghuni: string; tanggal: string; oleh: string }): Promise<number> {
  const dp = await tx.execute({ sql: 'SELECT no_inv FROM invoice_dp WHERE id_penghuni = ? AND void_pada IS NULL ORDER BY id', args: [p.idPenghuni] });
  let sisa = (await saldoTagihan(tx, { idPenghuni: p.idPenghuni, terbuka: true })).find((t) => t.id === p.tagihanId)?.sisa ?? 0;
  let terpotong = 0;
  for (const x of dp.rows) {
    const noInv = String(x.no_inv);
    const nominal = Math.min(sisa, await sisaDp(tx, noInv));
    if (nominal <= 0) continue;
    const dasar = `DPPAKAI-${noInv}#${p.tagihanId}`;
    // Potongan yang pernah dibatalkan menyisakan id-nya, jadi pakai nomor berikutnya.
    const n = Number((await tx.execute({ sql: "SELECT COUNT(*) AS c FROM akt_transaksi WHERE jenis = 'potong_dp' AND membalik_id IS NULL AND (id = ? OR substr(id, 1, ?) = ?)", args: [dasar, dasar.length + 1, `${dasar}-`] })).rows[0].c);
    const id = n ? `${dasar}-${n + 1}` : dasar;
    await tulisTransaksi(tx, {
      id, tanggal: p.tanggal, jenis: 'potong_dp', oleh: p.oleh, idPenghuni: p.idPenghuni, keterangan: `Pemakaian DP ${noInv}`,
      baris: [{ akun: 2004, debit: nominal, kredit: 0 }, { akun: 1003, debit: 0, kredit: nominal }]
    });
    await alokasikan(tx, id, p.tagihanId, nominal, p.tanggal);
    sisa -= nominal;
    terpotong += nominal;
  }
  return terpotong;
}

export async function terimaDepositBaru(db: Client, p: Uang & { noBooking: string }): Promise<void> {
  await dalamTransaksi(db, async (tx) => {
    await cekUang(tx, p);
    const r = await tx.execute({
      sql: "UPDATE booking SET deposit = ? WHERE no_booking = ? AND deposit = 0 AND status_booking IN ('Konfirmasi', 'Check-in')",
      args: [p.nominal, p.noBooking]
    });
    if (!r.rowsAffected) tolak('Booking tidak ditemukan atau depositnya sudah dicatat.');
    const b = await tx.execute({ sql: 'SELECT id_penghuni FROM booking WHERE no_booking = ?', args: [p.noBooking] });
    await tulisTransaksi(tx, {
      id: `DEP-${p.noBooking}`, tanggal: p.tanggal, jenis: 'deposit_terima', oleh: p.oleh, lampiranId: p.lampiranId,
      idPenghuni: (b.rows[0].id_penghuni as string | null) ?? null, keterangan: `Terima deposit jaminan ${p.noBooking}`,
      baris: [{ akun: p.kas, debit: p.nominal, kredit: 0 }, { akun: 2005, debit: 0, kredit: p.nominal }]
    });
  });
}

/** Potongan saat check-out disetujui: tagihan terbuka dari yang tertua, lalu kerusakan. */
export async function potongDeposit(
  tx: Transaction,
  p: { kkId: number; idPenghuni: string; tanggal: string; oleh: string; nominal: number; kerusakan: number }
): Promise<void> {
  let sisa = p.nominal;
  const lunasi: [number, number][] = [];
  for (const t of await saldoTagihan(tx, { idPenghuni: p.idPenghuni, terbuka: true })) {
    const n = Math.min(sisa, t.sisa);
    if (n <= 0) break;
    lunasi.push([t.id, n]);
    sisa -= n;
  }
  const bayar = lunasi.reduce((n, [, x]) => n + x, 0);
  if (bayar + p.kerusakan <= 0) return;
  const id = `DEPPOT-${p.kkId}`;
  const baru = await tulisTransaksi(tx, {
    id, tanggal: p.tanggal, jenis: 'deposit_potong', oleh: p.oleh, idPenghuni: p.idPenghuni, keterangan: `Potong deposit ${p.idPenghuni}`,
    baris: [
      { akun: 2005, debit: bayar + p.kerusakan, kredit: 0 },
      { akun: 1003, debit: 0, kredit: bayar },
      { akun: 4005, debit: 0, kredit: p.kerusakan }
    ]
  });
  if (!baru) return;
  for (const [tagihanId, n] of lunasi) await alokasikan(tx, id, tagihanId, n, p.tanggal);
}

/** Check-out disetujui: sewa hari lewat periode ditagih dulu, lalu deposit dipotong. */
export async function potongCheckout(
  tx: Transaction,
  p: { kkId: number; idPenghuni: string; tanggal: string; oleh: string; prorata: number; potong: number; kerusakan: number }
): Promise<void> {
  if (p.prorata > 0) {
    const o = await tx.execute({ sql: 'SELECT no_kamar FROM occupancy_history WHERE id_penghuni = ?', args: [p.idPenghuni] });
    await terbitTagihan(tx, {
      nomor: `PRORATA-${p.kkId}`, idPenghuni: p.idPenghuni, noKamar: String(o.rows[0]?.no_kamar ?? '-'),
      jenis: 'tambahan', sewa: p.prorata, tanggal: p.tanggal, oleh: p.oleh
    });
  }
  await potongDeposit(tx, { ...p, nominal: p.potong });
}

export async function kembalikanDepositBaru(db: Client, p: Omit<Uang, 'nominal'> & { kkId: number }): Promise<void> {
  await dalamTransaksi(db, async (tx) => {
    const r = await tx.execute({
      sql: "SELECT id_penghuni, deposit_dikembalikan FROM kondisi_kamar WHERE id = ? AND status_checkout = 'Disetujui' AND deposit_dikembalikan > 0",
      args: [p.kkId]
    });
    const k = r.rows[0] ?? tolak('Tidak ada deposit yang harus dikembalikan.');
    const nominal = Number(k.deposit_dikembalikan);
    await cekUang(tx, { ...p, nominal });
    const baru = await tulisTransaksi(tx, {
      id: `DEPKEM-${p.kkId}`, tanggal: p.tanggal, jenis: 'deposit_kembali', oleh: p.oleh, lampiranId: p.lampiranId,
      idPenghuni: (k.id_penghuni as string | null) ?? null, keterangan: `Pengembalian deposit ${k.id_penghuni ?? p.kkId}`,
      baris: [{ akun: 2005, debit: nominal, kredit: 0 }, { akun: p.kas, debit: 0, kredit: nominal }]
    });
    if (!baru) tolak('Deposit ini sudah dicatat dikembalikan.');
  });
}
