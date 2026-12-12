/* Jurnal deposit jaminan & pelunasan denda.
     Terima deposit : debit Kas  → kredit 2104 (Deposit Penghuni)
     Potong sewa    : debit 2104 → kredit 4101
     Potong denda / kerusakan : debit 2104 → kredit 4102
     Kembalikan     : debit 2104 → kredit Kas
     Denda dibayar tunai      : debit Kas  → kredit 4102
   Jumlah denda yang sudah dibayar dibaca dari jurnal (grup DENDA-<id sanksi>), tanpa kolom tambahan. */
import type { Transaction } from '@libsql/client';
import { turso } from './core/turso';
import { dalamTransaksi, idJurnalGrup, balikBarisJurnal } from './koreksi';
import { GalatAturan } from './poin/db';

export const AKUN_DEPOSIT = { deposit: 2104, sewa: 4101, denda: 4102 };

type Db = Pick<Transaction, 'execute'>;

const AKTIF = 'void_dari IS NULL AND dibalik_oleh IS NULL';

export async function jurnal(db: Db, p: { tanggal: string; debit: number; kredit: number; nominal: number; keterangan: string; grup: string }): Promise<number> {
  const r = await db.execute({
    sql: `INSERT INTO jurnal_transaksi (tanggal, akun_debit_kode, akun_kredit_kode, nominal, keterangan, kategori, grup_id)
          VALUES (?, ?, ?, ?, ?, 'Operasional', ?)`,
    args: [p.tanggal, p.debit, p.kredit, p.nominal, p.keterangan, p.grup]
  });
  return Number(r.lastInsertRowid);
}

export async function daftarAkunKas(): Promise<{ kode: number; nama: string }[]> {
  const r = await turso().execute("SELECT kode, nama_akun FROM coa WHERE grup_laporan = 'Kas & Bank' ORDER BY kode");
  return r.rows.map((x) => ({ kode: Number(x.kode), nama: String(x.nama_akun) }));
}

async function cekAkunKas(db: Db, kode: number): Promise<number> {
  const r = await db.execute({ sql: "SELECT 1 FROM coa WHERE kode = ? AND grup_laporan = 'Kas & Bank'", args: [kode] });
  if (!r.rows.length) throw new GalatAturan('Pilih akun kas/bank.');
  return kode;
}

const SISA_DENDA = `s.denda - COALESCE((SELECT SUM(nominal) FROM jurnal_transaksi WHERE grup_id = 'DENDA-' || s.id AND ${AKTIF}), 0)`;

export interface DendaTerbuka { id: number; idPenghuni: string; penghuni: string; nama: string; sisa: number }

export async function dendaTerbuka(db: Db, idPenghuni?: string): Promise<DendaTerbuka[]> {
  const r = await db.execute({
    sql: `SELECT s.id, s.id_penghuni, COALESCE(o.nama, s.id_penghuni) AS penghuni, s.nama, ${SISA_DENDA} AS sisa
          FROM sanksi_penghuni s LEFT JOIN occupancy_history o ON o.id_penghuni = s.id_penghuni
          WHERE s.denda > 0 AND s.dibayar_pada IS NULL AND s.status <> 'dibatalkan' ${idPenghuni ? 'AND s.id_penghuni = ?' : ''}
          ORDER BY s.id`,
    args: idPenghuni ? [idPenghuni] : []
  });
  return r.rows
    .map((x) => ({ id: Number(x.id), idPenghuni: String(x.id_penghuni), penghuni: String(x.penghuni), nama: String(x.nama), sisa: Number(x.sisa) }))
    .filter((x) => x.sisa > 0);
}

/** Catat pembayaran denda (boleh sebagian). Lunas → sanksi ditutup. */
export async function bayarSanksi(db: Db, s: DendaTerbuka, nominal: number, debit: number, tanggal: string): Promise<void> {
  const id = await jurnal(db, {
    tanggal, debit, kredit: AKUN_DEPOSIT.denda, nominal,
    keterangan: `Denda ${s.nama} - ${s.penghuni}`, grup: `DENDA-${s.id}`
  });
  const lunas = nominal >= s.sisa;
  await db.execute({
    sql: `UPDATE sanksi_penghuni SET jurnal_id = ?, dibayar_pada = ?, status = CASE WHEN ? THEN 'selesai' ELSE status END WHERE id = ?`,
    args: [id, lunas ? tanggal : null, lunas ? 1 : 0, s.id]
  });
}

export async function bayarDendaTunai(sanksiId: number, akunKas: number, tanggal: string): Promise<void> {
  await dalamTransaksi(async (tx) => {
    const s = (await dendaTerbuka(tx)).find((x) => x.id === sanksiId);
    if (!s) throw new GalatAturan('Denda tidak ditemukan atau sudah lunas.');
    await bayarSanksi(tx, s, s.sisa, await cekAkunKas(tx, akunKas), tanggal);
  });
}

/** Potongan deposit saat approval check-out: sewa dulu, lalu denda, sisanya potongan kerusakan. */
export async function jurnalPotongan(
  tx: Db,
  p: { kkId: number; idPenghuni: string; tanggal: string; sewa: number; denda: number; kerusakan: number }
): Promise<void> {
  const umum = { tanggal: p.tanggal, debit: AKUN_DEPOSIT.deposit, grup: `DEPPOT-${p.kkId}` };
  if (p.sewa > 0) await jurnal(tx, { ...umum, kredit: AKUN_DEPOSIT.sewa, nominal: p.sewa, keterangan: `Potong deposit: sewa tertunggak - ${p.idPenghuni}` });
  let sisa = p.denda;
  for (const s of await dendaTerbuka(tx, p.idPenghuni)) {
    const n = Math.min(sisa, s.sisa);
    if (n <= 0) break;
    await bayarSanksi(tx, s, n, AKUN_DEPOSIT.deposit, p.tanggal);
    sisa -= n;
  }
  if (p.kerusakan > 0) await jurnal(tx, { ...umum, kredit: AKUN_DEPOSIT.denda, nominal: p.kerusakan, keterangan: `Potong deposit: kerusakan - ${p.idPenghuni}` });
}

export async function terimaDeposit(p: { noBooking: string; nominal: number; akunKas: number; tanggal: string }): Promise<void> {
  if (!Number.isInteger(p.nominal) || p.nominal <= 0) throw new GalatAturan('Nominal deposit harus lebih dari Rp0.');
  await dalamTransaksi(async (tx) => {
    const debit = await cekAkunKas(tx, p.akunKas);
    const r = await tx.execute({
      sql: "UPDATE booking SET deposit = ? WHERE no_booking = ? AND deposit = 0 AND status_booking IN ('Konfirmasi', 'Check-in')",
      args: [p.nominal, p.noBooking]
    });
    if (r.rowsAffected === 0) throw new GalatAturan('Booking tidak ditemukan atau depositnya sudah dicatat.');
    const b = await tx.execute({ sql: 'SELECT nama_penyewa FROM booking WHERE no_booking = ?', args: [p.noBooking] });
    await jurnal(tx, {
      tanggal: p.tanggal, debit, kredit: AKUN_DEPOSIT.deposit, nominal: p.nominal,
      keterangan: `Terima deposit jaminan - ${b.rows[0].nama_penyewa}`, grup: `DEP-${p.noBooking}`
    });
  });
}

/** Koreksi salah catat: jurnal dibalik, deposit dikosongkan. Tidak bisa setelah check-out disetujui. */
export async function batalkanDeposit(noBooking: string, alasan: string): Promise<void> {
  if (alasan.trim().length < 5) throw new GalatAturan('Alasan pembatalan wajib diisi (minimal 5 karakter).');
  const ids = await idJurnalGrup(`DEP-${noBooking}`);
  await dalamTransaksi(async (tx) => {
    const r = await tx.execute({
      sql: `UPDATE booking SET deposit = 0 WHERE no_booking = ? AND deposit > 0 AND NOT EXISTS
              (SELECT 1 FROM kondisi_kamar k WHERE k.id_penghuni = booking.id_penghuni AND k.status_checkout = 'Disetujui')`,
      args: [noBooking]
    });
    if (r.rowsAffected === 0) throw new GalatAturan('Deposit tidak bisa dibatalkan (belum ada, atau check-out sudah disetujui).');
    await balikBarisJurnal(tx, ids, alasan.trim().slice(0, 300));
  });
}

/** Deposit yang sudah diputuskan di approval check-out tetapi uangnya belum dicatat keluar. */
export async function depositBelumDikembalikan() {
  const r = await turso().execute(
    `SELECT k.id, k.nama_penghuni, k.no_kamar, k.deposit_dikembalikan AS nominal FROM kondisi_kamar k
     WHERE k.status_checkout = 'Disetujui' AND k.deposit_dikembalikan > 0
       AND EXISTS (SELECT 1 FROM booking b WHERE b.id_penghuni = k.id_penghuni AND b.deposit > 0)
       AND NOT EXISTS (SELECT 1 FROM jurnal_transaksi WHERE grup_id = 'DEPKEM-' || k.id AND ${AKTIF})
     ORDER BY k.id`
  );
  return r.rows.map((x) => ({ id: Number(x.id), nama: String(x.nama_penghuni ?? ''), kamar: String(x.no_kamar), nominal: Number(x.nominal) }));
}

export async function kembalikanDeposit(kkId: number, akunKas: number, tanggal: string): Promise<void> {
  await dalamTransaksi(async (tx) => {
    const kredit = await cekAkunKas(tx, akunKas);
    const r = await tx.execute({
      sql: `SELECT nama_penghuni, deposit_dikembalikan FROM kondisi_kamar WHERE id = ? AND status_checkout = 'Disetujui' AND deposit_dikembalikan > 0
              AND NOT EXISTS (SELECT 1 FROM jurnal_transaksi WHERE grup_id = ? AND ${AKTIF})`,
      args: [kkId, `DEPKEM-${kkId}`]
    });
    if (!r.rows.length) throw new GalatAturan('Deposit ini sudah dicatat dikembalikan.');
    await jurnal(tx, {
      tanggal, debit: AKUN_DEPOSIT.deposit, kredit, nominal: Number(r.rows[0].deposit_dikembalikan),
      keterangan: `Pengembalian deposit - ${r.rows[0].nama_penghuni}`, grup: `DEPKEM-${kkId}`
    });
  });
}

export async function bookingDeposit() {
  const r = await turso().execute(
    `SELECT no_booking, nama_penyewa, kamar_no, deposit FROM booking
     WHERE status_booking IN ('Konfirmasi', 'Check-in') ORDER BY kamar_no`
  );
  return r.rows.map((x) => ({ noBooking: String(x.no_booking), nama: String(x.nama_penyewa ?? ''), kamar: String(x.kamar_no ?? ''), deposit: Number(x.deposit ?? 0) }));
}
