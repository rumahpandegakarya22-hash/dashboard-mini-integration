/* Satu-satunya pintu penulisan jurnal baru: simpan dan batalkan. */
import type { Client, Transaction } from '@libsql/client';
import { parseDateISO } from '../core/validate';
import { JENIS_MODUL, skemaTransaksi, susunBaris, type Baris, type InputTransaksi } from './jenis';

export type KodeGalat = 'INVALID' | 'MIRIP' | 'TERKUNCI' | 'KAS_MINUS' | 'SUDAH_BATAL';
export class AkuntansiError extends Error {
  constructor(public kode: KodeGalat, pesan: string) { super(pesan); }
}
export interface Meta {
  /** UUID dibuat form, supaya kirim ulang tidak menggandakan. */
  id: string;
  tanggal: string; keterangan: string; lampiranId: string; oleh: string; hariIni: string;
  tetapSimpan?: boolean;
}

const tolak = (kode: KodeGalat, pesan: string): never => { throw new AkuntansiError(kode, pesan); };
type Eksekutor = Client | Transaction;

/** Saldo menurut saldo normal akun; `sampai` = hanya transaksi bertanggal sampai hari itu. */
export async function saldoAkun(db: Eksekutor, kode: number, sampai = '9999-12-31'): Promise<number> {
  const r = await db.execute({
    sql: `SELECT COALESCE(SUM(CASE WHEN t.tanggal <= ? THEN j.debit - j.kredit END), 0) * (CASE a.saldo_normal WHEN 'Debit' THEN 1 ELSE -1 END) AS s
          FROM akt_akun a LEFT JOIN akt_jurnal j ON j.akun_kode = a.kode LEFT JOIN akt_transaksi t ON t.id = j.transaksi_id WHERE a.kode = ?`,
    args: [sampai, kode]
  });
  return Number(r.rows[0]?.s ?? 0);
}

/** Tiap akun harus sesuai perannya di jenis transaksi itu. */
function syaratAkun(i: InputTransaksi): { kode: number; kas?: true; kelompok?: string; kecuali?: number[] }[] {
  const kas = (kode: number) => ({ kode, kas: true as const });
  switch (i.jenis) {
    // 5007 hanya diisi penyusutan otomatis.
    case 'beban': return [{ kode: i.akun, kelompok: 'Beban', kecuali: [5007] }, ...(typeof i.sumber === 'number' ? [kas(i.sumber)] : [])];
    // 2004, 2005, 2009 punya alurnya sendiri (tagihan, deposit, pembelian).
    case 'bayar_utang': return [{ kode: i.akun, kelompok: 'Liabilitas', kecuali: [2004, 2005, 2009] }, kas(i.kas)];
    case 'pendapatan_lain': return [{ kode: i.akun, kelompok: 'Pendapatan', kecuali: [4001, 4005, 4901] }, kas(i.kas)];
    case 'pindah_kas': return [kas(i.dari), kas(i.ke)];
    case 'beban_dimuka': return [{ kode: i.akun, kelompok: 'Beban', kecuali: [5007] }, kas(i.kas)];
    default: return [kas(i.kas)];
  }
}

async function cekAkun(tx: Transaction, i: InputTransaksi) {
  for (const s of syaratAkun(i)) {
    const a = (await tx.execute({ sql: 'SELECT nama, kelompok, kas_bank, aktif FROM akt_akun WHERE kode = ?', args: [s.kode] })).rows[0];
    if (!a || !a.aktif) tolak('INVALID', `Akun ${s.kode} tidak tersedia.`);
    if (s.kas && !a.kas_bank) tolak('INVALID', `${a.nama} bukan akun kas atau bank.`);
    if (s.kelompok && (a.kelompok !== s.kelompok || s.kecuali?.includes(s.kode))) tolak('INVALID', `${a.nama} tidak bisa dipakai di sini.`);
  }
}

/** Bulan sebelum bulan terkunci ikut tertutup: menulis di sana akan mengubah saldo yang sudah dikunci. */
export async function periodeTertutup(tx: Transaction, tanggal: string): Promise<boolean> {
  return (await tx.execute({ sql: 'SELECT 1 FROM akt_periode_tutup WHERE periode >= ?', args: [tanggal.slice(0, 7)] })).rows.length > 0;
}

async function cekPeriode(tx: Transaction, tanggal: string) {
  if (await periodeTertutup(tx, tanggal)) tolak('TERKUNCI', `Periode ${tanggal.slice(0, 7)} sudah dikunci.`);
}

/** Jurnal otomatis untuk bulan terkunci pindah ke awal periode terbuka berikutnya. */
export async function tanggalTerbuka(tx: Transaction, tanggal: string): Promise<string> {
  let [periode, hasil] = [tanggal.slice(0, 7), tanggal];
  while (await periodeTertutup(tx, hasil)) {
    const [y, m] = periode.split('-').map(Number);
    periode = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
    hasil = `${periode}-01`;
  }
  return hasil;
}

async function tulisBaris(tx: Transaction, id: string, baris: Baris[]) {
  for (const b of baris) {
    await tx.execute({ sql: 'INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES (?, ?, ?, ?)', args: [id, b.akun, b.debit, b.kredit] });
  }
  for (const b of baris.filter((x) => x.kredit > 0)) {
    const a = (await tx.execute({ sql: 'SELECT nama, kas_bank FROM akt_akun WHERE kode = ?', args: [b.akun] })).rows[0];
    if (a.kas_bank && (await saldoAkun(tx, b.akun)) < 0) tolak('KAS_MINUS', `Saldo ${a.nama} tidak cukup.`);
  }
}

export async function dalamTransaksi<T>(db: Client, kerja: (tx: Transaction) => Promise<T>): Promise<T> {
  const tx = await db.transaction('write');
  try {
    const hasil = await kerja(tx);
    await tx.commit();
    return hasil;
  } catch (e) {
    await tx.rollback().catch(() => {});
    if (e instanceof Error && e.message.includes('Akun sudah nonaktif')) tolak('INVALID', 'Akun yang dipakai sudah nonaktif.');
    throw e;
  } finally {
    tx.close();
  }
}

/** Sidik baris jurnal, untuk mengenali input yang sama. */
const sidik = (baris: Baris[]) => baris.map((b) => `${b.akun}:${b.debit}:${b.kredit}`).sort().join('|');

export async function catatTransaksi(db: Client, input: InputTransaksi, meta: Meta): Promise<{ id: string; sudahAda: boolean }> {
  const hasil = skemaTransaksi.safeParse(input);
  if (!hasil.success) tolak('INVALID', 'Isian belum lengkap atau tidak sesuai.');
  const i = hasil.data!;
  if (!meta.id) tolak('INVALID', 'ID transaksi kosong.');
  if (!meta.lampiranId?.trim()) tolak('INVALID', 'Lampiran bukti wajib.');
  if (!meta.keterangan?.trim()) tolak('INVALID', 'Keterangan wajib.');
  try { parseDateISO(meta.tanggal); } catch (e) { tolak('INVALID', (e as Error).message); }
  if (meta.tanggal > meta.hariIni) tolak('INVALID', 'Tanggal tidak boleh di masa depan.');
  const baris = susunBaris(i);

  return dalamTransaksi(db, async (tx) => {
    const ada = await tx.execute({
      sql: 'SELECT t.tanggal, j.akun_kode, j.debit, j.kredit FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id WHERE t.id = ?',
      args: [meta.id]
    });
    if (ada.rows.length) {
      // Kirim ulang yang sama = berhasil. Isi yang sudah diubah tidak boleh dilaporkan tersimpan.
      const lama = ada.rows.map((x) => ({ akun: Number(x.akun_kode), debit: Number(x.debit), kredit: Number(x.kredit) }));
      if (ada.rows[0].tanggal !== meta.tanggal || sidik(lama) !== sidik(baris)) tolak('INVALID', 'Transaksi ini sudah tersimpan dengan isi lain. Periksa daftar transaksi.');
      return { id: meta.id, sudahAda: true };
    }
    await cekPeriode(tx, meta.tanggal);
    await cekAkun(tx, i);

    if (i.jenis === 'saldo_awal') {
      const r = await tx.execute({
        sql: `SELECT 1 FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id
              WHERE t.jenis = 'saldo_awal' AND t.membalik_id IS NULL AND j.akun_kode = ?
                AND NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = t.id)`,
        args: [i.kas]
      });
      if (r.rows.length) tolak('INVALID', 'Saldo awal akun ini sudah dicatat.');
      const riwayat = await tx.execute({ sql: "SELECT 1 FROM akt_jurnal WHERE akun_kode = ? AND transaksi_id LIKE 'LAMA-%' LIMIT 1", args: [i.kas] });
      if (riwayat.rows.length) tolak('INVALID', 'Saldo akun ini sudah terbawa dari riwayat salinan, saldo awal tidak perlu.');
    }

    if (!meta.tetapSimpan) {
      const r = await tx.execute({
        sql: `SELECT t.id, j.akun_kode, j.debit, j.kredit FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id
              WHERE t.tanggal = ? AND t.jenis = ? AND t.membalik_id IS NULL
                AND NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = t.id)`,
        args: [meta.tanggal, i.jenis]
      });
      const lama = new Map<string, Baris[]>();
      for (const x of r.rows) {
        const id = String(x.id);
        lama.set(id, [...(lama.get(id) ?? []), { akun: Number(x.akun_kode), debit: Number(x.debit), kredit: Number(x.kredit) }]);
      }
      if ([...lama.values()].some((b) => sidik(b) === sidik(baris))) tolak('MIRIP', 'Ada transaksi yang sama persis di tanggal ini. Tetap simpan?');
    }

    await tx.execute({
      sql: 'INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, lampiran_id, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?)',
      args: [meta.id, meta.tanggal, i.jenis, meta.keterangan.trim(), meta.lampiranId, meta.oleh]
    });
    await tulisBaris(tx, meta.id, baris);
    if (i.jenis === 'beli_aset') {
      // catatan = id transaksi, dipakai saat pembatalan.
      await tx.execute({
        sql: 'INSERT INTO aset_tetap (nama, kategori, harga_perolehan, tanggal_perolehan, umur_bulan, nilai_buku, catatan) VALUES (?, ?, ?, ?, ?, ?, ?)',
        args: [i.nama, i.kategori, i.nominal, meta.tanggal, i.umurBulan, i.nominal, meta.id]
      });
    }
    if (i.jenis === 'beban_dimuka') await amortisasi(tx, i, meta);
    return { id: meta.id, sudahAda: false };
  });
}

export interface TransaksiSistem {
  id: string; tanggal: string; jenis: string; keterangan: string; baris: Baris[]; oleh: string;
  /** Ada lampiran = input manual (uang), tanpa lampiran = buatan sistem. */
  lampiranId?: string;
  idPenghuni?: string | null; pihak?: string | null;
  kategori?: 'Operasional' | 'Non-Operasional';
}

/** Pintu jurnal untuk modul (tagihan, titipan, stok). false = id sudah ada. */
export async function tulisTransaksi(tx: Transaction, t: TransaksiSistem): Promise<boolean> {
  const baris = t.baris.filter((b) => b.debit || b.kredit);
  if (baris.reduce((n, b) => n + b.debit - b.kredit, 0) !== 0) tolak('INVALID', 'Jurnal tidak seimbang.');
  if ((await tx.execute({ sql: 'SELECT 1 FROM akt_transaksi WHERE id = ?', args: [t.id] })).rows.length) return false;
  await cekPeriode(tx, t.tanggal);
  await tx.execute({
    sql: `INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, kategori, sumber, id_penghuni, pihak, lampiran_id, dibuat_oleh)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [t.id, t.tanggal, t.jenis, t.keterangan, t.kategori ?? 'Operasional', t.lampiranId ? 'manual' : 'sistem', t.idPenghuni ?? null, t.pihak ?? null, t.lampiranId ?? null, t.oleh]
  });
  await tulisBaris(tx, t.id, baris);
  return true;
}

/** Beban dibayar di muka dipecah rata per akhir bulan, mulai bulan bayar; sisa pembulatan di bulan terakhir. */
async function amortisasi(tx: Transaction, i: Extract<InputTransaksi, { jenis: 'beban_dimuka' }>, meta: Meta) {
  const [y, m] = meta.tanggal.split('-').map(Number);
  const per = Math.floor(i.nominal / i.jumlahBulan);
  for (let n = 1; n <= i.jumlahBulan; n++) {
    const nominal = n === i.jumlahBulan ? i.nominal - per * (n - 1) : per;
    await tulisTransaksi(tx, {
      id: `AMT-${meta.id}-${n}`, tanggal: await tanggalTerbuka(tx, new Date(Date.UTC(y, m + n - 1, 0)).toISOString().slice(0, 10)),
      jenis: 'amortisasi', oleh: meta.oleh, keterangan: `Amortisasi bln-${n}/${i.jumlahBulan}: ${meta.keterangan.trim()}`,
      baris: [{ akun: i.akun, debit: nominal, kredit: 0 }, { akun: 1005, debit: 0, kredit: nominal }]
    });
  }
}

/** Pembelian aset dibatalkan: aset dinonaktifkan dan penyusutannya ikut dibalik. */
async function lepasAset(tx: Transaction, transaksiId: string, p: { alasan: string; oleh: string; hariIni: string }) {
  for (const a of (await tx.execute({ sql: 'SELECT id FROM aset_tetap WHERE catatan = ?', args: [transaksiId] })).rows) {
    const awalan = `SUSUT-${a.id}-`;
    const susut = await tx.execute({ sql: 'SELECT id FROM akt_transaksi WHERE membalik_id IS NULL AND substr(id, 1, ?) = ?', args: [awalan.length, awalan] });
    for (const s of susut.rows) await balikTransaksi(tx, String(s.id), p);
    await tx.execute({ sql: 'DELETE FROM penyusutan_posting WHERE aset_id = ?', args: [a.id] });
    await tx.execute({ sql: 'UPDATE aset_tetap SET aktif = 0, nilai_buku = harga_perolehan WHERE id = ?', args: [a.id] });
  }
}

export async function balikTransaksi(tx: Transaction, id: string, p: { alasan: string; oleh: string; hariIni: string }): Promise<string> {
  if (!p.alasan?.trim()) tolak('INVALID', 'Alasan pembatalan wajib.');
  const t = (await tx.execute({ sql: 'SELECT tanggal, jenis, keterangan, id_penghuni, membalik_id FROM akt_transaksi WHERE id = ?', args: [id] })).rows[0];
  if (!t) tolak('INVALID', 'Transaksi tidak ditemukan.');
  if (t.membalik_id) tolak('SUDAH_BATAL', 'Ini jurnal pembatalan, tidak bisa dibatalkan.');
  const sudah = await tx.execute({ sql: 'SELECT 1 FROM akt_transaksi WHERE membalik_id = ?', args: [id] });
  if (sudah.rows.length) tolak('SUDAH_BATAL', 'Transaksi sudah dibatalkan.');
  // Jurnal bertanggal depan (pengakuan sewa) dibalik di tanggal yang sama.
  const tanggal = String(t.tanggal) > p.hariIni ? String(t.tanggal) : p.hariIni;
  await cekPeriode(tx, tanggal);

  const idPembalik = `BALIK-${id}`;
  await tx.execute({
    sql: 'INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, id_penghuni, membalik_id, alasan, dibuat_oleh) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    args: [idPembalik, tanggal, t.jenis, `Pembatalan: ${t.keterangan}`, t.id_penghuni, id, p.alasan.trim(), p.oleh]
  });
  const baris = (await tx.execute({ sql: 'SELECT akun_kode, debit, kredit FROM akt_jurnal WHERE transaksi_id = ? ORDER BY id', args: [id] })).rows;
  await tulisBaris(tx, idPembalik, baris.map((b) => ({ akun: Number(b.akun_kode), debit: Number(b.kredit), kredit: Number(b.debit) })));
  return idPembalik;
}

export async function batalkanTransaksi(db: Client, id: string, p: { alasan: string; oleh: string; hariIni: string; bolehSaldoAwal?: boolean }): Promise<{ idPembalik: string }> {
  return dalamTransaksi(db, async (tx) => {
    const t = (await tx.execute({ sql: 'SELECT jenis FROM akt_transaksi WHERE id = ?', args: [id] })).rows[0];
    if (t && JENIS_MODUL.has(String(t.jenis))) tolak('INVALID', 'Batalkan lewat menu asalnya.');
    if (t?.jenis === 'saldo_awal' && !p.bolehSaldoAwal) tolak('INVALID', 'Saldo awal hanya bisa dibatalkan Owner.');
    if (t?.jenis === 'beli_aset') await lepasAset(tx, id, p);
    if (t?.jenis === 'beban_dimuka') {
      const awalan = `AMT-${id}-`;
      const anak = await tx.execute({ sql: 'SELECT id FROM akt_transaksi WHERE membalik_id IS NULL AND substr(id, 1, ?) = ?', args: [awalan.length, awalan] });
      for (const a of anak.rows) await balikTransaksi(tx, String(a.id), p);
    }
    return { idPembalik: await balikTransaksi(tx, id, p) };
  });
}
