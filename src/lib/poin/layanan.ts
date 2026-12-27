/* Pencatatan dan tindak lanjut pelanggaran berpoin. Semua waktu 'YYYY-MM-DD HH:MM' WIB.
   `db` dan `kini` diisi pemanggil supaya bisa dites. Tidak ada cron: catatan yang masa keberatannya habis
   diberlakukan oleh `sinkron`, yang dipanggil setiap daftar dibuka dan sebelum setiap aksi. */

import { tautanR2 } from '../url-berkas';
import { terbitTagihan, voidTagihanTx } from '../akuntansi/tagihan';
import { bukuBaru } from '../laporan/sumber';
import type { Client, InValue, Transaction } from '@libsql/client';
import { z } from 'zod';
import { bacaAturan, GalatAturan } from './db';
import { catatanDihitung, eskalasiUntuk, poinAktif, usulAkhiriSewa, type RencanaSanksi, type Tingkat } from './hitung';
import { cocokkan, harapanSanksi, jatuhBerlaku, tambahJam, type BarisSanksi, type CatatanLengkap } from './riwayat';

export interface Konteks {
  db: Client;
  kini: string;
}

const tanggalSah = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const teksPendek = (maks: number) => z.string().trim().max(maks);
/** Bukti hanya berasal dari unggahan ke Drive, jadi alamat lain tidak diterima. */
function tautanDrive(s: string): boolean {
  if (tautanR2(s)) return true;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && (u.hostname === 'drive.google.com' || u.hostname === 'docs.google.com');
  } catch {
    return false;
  }
}

const MasukanSkema = z.object({
  idPenghuni: z.string().trim().min(1, 'Penghuni wajib dipilih.'),
  kode: z.string().trim().min(1, 'Kode pelanggaran wajib dipilih.'),
  tanggal: z.string().refine(tanggalSah, 'Tanggal kejadian tidak valid.'),
  jam: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/, 'Jam tidak valid.'),
  area: teksPendek(100),
  deskripsi: z.string().trim().min(1, 'Deskripsi wajib diisi.').max(500),
  tindakan: teksPendek(500),
  buktiUrl: z.string().trim().max(500).refine((s) => s === '' || tautanDrive(s), 'Tautan bukti harus berkas Google Drive hasil unggahan.'),
  saksi: teksPendek(200),
  jumlahSatuan: z.number({ invalid_type_error: 'Jumlah harus angka.' }).int('Jumlah harus angka bulat.').min(0).max(100_000_000),
});
export type Masukan = z.infer<typeof MasukanSkema>;

const teks = (v: unknown) => (v == null ? '' : String(v));
const mungkin = (v: unknown) => (v == null || v === '' ? null : String(v));
const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

interface Baris extends CatatanLengkap {
  idPenghuni: string;
  lama: boolean;
  deskripsi: string;
  buktiUrl: string | null;
  saksi: string | null;
  area: string | null;
  jam: string | null;
  diberitahuPada: string | null;
  keberatanPada: string | null;
  keberatanAlasan: string | null;
  voidAlasan: string | null;
}

type Pembaca = Pick<Client, 'execute'> | Transaction;

async function bacaCatatan(db: Pembaca, idPenghuni?: string): Promise<Baris[]> {
  const r = await db.execute({
    sql: `SELECT * FROM pelanggaran_peraturan ${idPenghuni ? 'WHERE id_penghuni = ?' : ''} ORDER BY tanggal, id`,
    args: idPenghuni ? [idPenghuni] : [],
  });
  return r.rows.map((x) => {
    // Catatan dari form lama tidak punya status: tampil sebagai riwayat, tidak pernah berpoin.
    const lama = x.status == null;
    return {
      id: Number(x.id), idPenghuni: teks(x.id_penghuni), tanggal: teks(x.tanggal).slice(0, 10), kode: teks(x.kode), nama: teks(x.jenis),
      poin: Number(x.poin ?? 0), jendelaEskalasiHari: Number(x.jendela_eskalasi_hari ?? 0), poinEskalasi: Number(x.poin_eskalasi ?? 0),
      masaHangusHari: Number(x.masa_hangus_hari ?? 0), hariBersih: Number(x.hari_bersih ?? 0), poinTurun: Number(x.poin_turun ?? 0),
      status: (lama ? 'dicatat' : teks(x.status)) as Baris['status'], void: x.void_pada != null, lama,
      suratLangsung: x.surat_langsung == null ? null : Number(x.surat_langsung),
      dendaSatuan: Number(x.denda_satuan ?? 0), jumlahSatuan: Number(x.jumlah_satuan ?? 0),
      deskripsi: teks(x.deskripsi), buktiUrl: mungkin(x.bukti_url), saksi: mungkin(x.saksi), area: mungkin(x.area), jam: mungkin(x.jam),
      diberitahuPada: mungkin(x.diberitahu_pada), keberatanPada: mungkin(x.keberatan_pada), keberatanAlasan: mungkin(x.keberatan_alasan),
      voidAlasan: mungkin(x.void_alasan), tangga: x.tangga_salinan ? (JSON.parse(teks(x.tangga_salinan)) as Tingkat[]) : null,
    };
  });
}

async function satu(db: Pembaca, id: number): Promise<Baris> {
  const r = await db.execute({ sql: 'SELECT id_penghuni FROM pelanggaran_peraturan WHERE id = ?', args: [id] });
  if (!r.rows.length) throw new GalatAturan('Catatan tidak ditemukan.');
  return (await bacaCatatan(db, teks(r.rows[0].id_penghuni))).find((c) => c.id === id)!;
}

/** Satu penulis pada satu waktu, supaya dua permintaan bersamaan tidak menghitung dari riwayat yang sama. */
let antrean: Promise<unknown> = Promise.resolve();
function transaksi<T>(db: Client, kerja: (tx: Transaction) => Promise<T>): Promise<T> {
  const jalan = antrean.then(async () => {
    const tx = await db.transaction('write');
    try {
      const hasil = await kerja(tx);
      await tx.commit();
      return hasil;
    } finally {
      tx.close();
    }
  });
  antrean = jalan.catch(() => {});
  return jalan;
}

const layak = (xs: Baris[]) => xs.filter((c) => !c.lama);
const jadiBaris = (r: Record<string, unknown>): BarisSanksi => ({
  rowId: Number(r.id), id: Number(r.pelanggaran_id), jenis: teks(r.jenis) as BarisSanksi['jenis'], ambang: Number(r.ambang),
  status: teks(r.status), dipertahankan: Number(r.dipertahankan) === 1,
});
type Aturan = Awaited<ReturnType<typeof bacaAturan>>;
/** Sanksi milik catatan yang di-void tidak menutup tingkat apa pun dan tidak ditinjau lagi. */
function barisBerlaku(rows: Record<string, unknown>[], catatan: Baris[]): BarisSanksi[] {
  const dibuang = new Set(catatan.filter((c) => c.void).map((c) => c.id));
  return rows.map(jadiBaris).filter((b) => !dibuang.has(b.id));
}

/** Riwayat satu penghuni beserta selisihnya dengan sanksi tersimpan. */
async function tinjauan(db: Pembaca, idPenghuni: string, { parameter, tangga }: Aturan, semua?: Baris[]) {
  const catatan = semua ?? layak(await bacaCatatan(db, idPenghuni));
  const r = await db.execute({ sql: 'SELECT * FROM sanksi_penghuni WHERE id_penghuni = ?', args: [idPenghuni] });
  return cocokkan(harapanSanksi(catatan, parameter.berlakuSejak, tangga), barisBerlaku(r.rows, catatan));
}

/** Jatuh tempo dihitung sejak sanksi dibuat, bukan sejak masa keberatan habis: denda tidak lahir sudah terlambat. */
const jatuhTempo = (denda: number, kini: string, hari: number) => (denda > 0 ? tambahJam(kini, hari * 24).slice(0, 10) : null);

async function sisipSanksi(tx: Transaction, idPenghuni: string, id: number, s: RencanaSanksi, status: string, tempo: string | null, kini: string) {
  const r = await tx.execute({
    sql: `INSERT OR IGNORE INTO sanksi_penghuni (id_penghuni, pelanggaran_id, jenis, ambang, nama, denda, jatuh_tempo, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [idPenghuni, id, s.jenis, s.ambang, s.nama, s.denda, tempo, status],
  });
  if (!bukuBaru() || !r.rowsAffected || s.denda <= 0 || status === 'dibatalkan') return;
  const o = await tx.execute({ sql: 'SELECT no_kamar FROM occupancy_history WHERE id_penghuni = ?', args: [idPenghuni] });
  await terbitTagihan(tx, {
    nomor: `DND-${r.lastInsertRowid}`, idPenghuni, noKamar: String(o.rows[0]?.no_kamar ?? '-'), jenis: 'denda',
    sewa: 0, denda: s.denda, tanggal: kini.slice(0, 10), oleh: 'sistem',
  });
}

async function batalkanTagihanDenda(tx: Transaction, sanksiId: number, alasan: string, oleh: string, kini: string) {
  if (!bukuBaru()) return;
  const r = await tx.execute({ sql: 'SELECT tagihan_id, dibayar FROM akt_tagihan_saldo WHERE nomor = ? AND void_pada IS NULL', args: [`DND-${sanksiId}`] });
  const t = r.rows[0];
  if (!t) return;
  if (Number(t.dibayar) > 0) throw new GalatAturan('Denda catatan ini sudah dibayar; koreksi pembayarannya dulu.');
  await voidTagihanTx(tx, { tagihanId: Number(t.tagihan_id), alasan, oleh, hariIni: kini.slice(0, 10) });
}

async function berlakukan(ctx: Konteks, id: number, waktu: string, oleh: string): Promise<void> {
  const aturan = await bacaAturan(ctx.db);
  await transaksi(ctx.db, async (tx) => {
    const c = await satu(tx, id);
    if (c.lama || c.void || c.status !== 'dicatat') return;
    // Diperiksa lagi di dalam transaksi: keberatan bisa masuk dari permintaan lain sesaat sebelum ini.
    if (oleh === 'otomatis' && c.keberatanPada) return;
    const semua = layak(await bacaCatatan(tx, c.idPenghuni)).map((x) => (x.id === id ? { ...x, status: 'berlaku' as const, tangga: aturan.tangga } : x));
    const buat = (await tinjauan(tx, c.idPenghuni, aturan, semua)).kurang.filter((s) => s.id === id);
    await tx.execute({
      sql: `UPDATE pelanggaran_peraturan SET status = 'berlaku', berlaku_pada = ?, diputus_oleh = ?, diputus_pada = ?, tangga_salinan = ?
            WHERE id = ? AND status = 'dicatat' AND void_pada IS NULL`,
      args: [waktu, oleh, waktu, JSON.stringify(aturan.tangga), id],
    });
    for (const s of buat) await sisipSanksi(tx, c.idPenghuni, id, s, 'belum_dilaksanakan', jatuhTempo(s.denda, ctx.kini, aturan.parameter.hariBayarDenda), ctx.kini);
    await tx.execute({
      sql: `INSERT INTO audit_log (ts, request_id, username, role, module_id, action, target, row_ref, new_data, status)
            VALUES (?, ?, ?, ?, 'pelanggaran-peraturan', 'UPDATE', 'Turso → pelanggaran berlaku', ?, ?, 'sukses')`,
      args: [new Date().toISOString(), `pelanggaran-berlaku-${id}`, oleh, oleh === 'otomatis' ? 'sistem' : 'owner', id,
        JSON.stringify({ status: 'berlaku', berlakuPada: waktu, sanksi: buat.map((s) => ({ jenis: s.jenis, ambang: s.ambang, denda: s.denda })) })],
    });
  });
}

/** Berlakukan semua catatan yang masa keberatannya sudah habis, mulai dari yang jatuh paling awal. */
export async function sinkron(ctx: Konteks): Promise<void> {
  const { parameter } = await bacaAturan(ctx.db);
  const jatuh = layak(await bacaCatatan(ctx.db))
    .map((c) => ({ id: c.id, waktu: jatuhBerlaku(c, parameter.jamKeberatan, ctx.kini) }))
    .filter((x): x is { id: number; waktu: string } => x.waktu != null)
    .sort((a, b) => a.waktu.localeCompare(b.waktu) || a.id - b.id);
  for (const x of jatuh) await berlakukan(ctx, x.id, x.waktu, 'otomatis');
}

async function periksa(input: unknown, ctx: Konteks) {
  const cek = MasukanSkema.safeParse(input);
  if (!cek.success) throw new GalatAturan(cek.error.issues[0]?.message ?? 'Isian tidak valid.');
  const m = cek.data;
  if (m.tanggal > ctx.kini.slice(0, 10)) throw new GalatAturan('Tanggal kejadian tidak boleh di masa depan.');
  const { aturan, tangga, parameter } = await bacaAturan(ctx.db);
  const a = aturan.find((x) => x.kode === m.kode && x.aktif);
  if (!a) throw new GalatAturan(`Kode pelanggaran ${m.kode} tidak ada atau nonaktif.`);
  const ada = await ctx.db.execute({ sql: 'SELECT 1 FROM occupancy_history WHERE id_penghuni = ?', args: [m.idPenghuni] });
  if (!ada.rows.length) throw new GalatAturan('Penghuni tidak ditemukan.');
  if (a.dendaSatuan > 0 && m.jumlahSatuan < 1) throw new GalatAturan(`Isi jumlah ${a.satuan} untuk ${a.kode}.`);
  return { m: { ...m, jumlahSatuan: a.dendaSatuan > 0 ? m.jumlahSatuan : 0 }, a, tangga, parameter };
}

const calon = (id: number, m: Masukan, a: Awaited<ReturnType<typeof periksa>>['a'], p: Awaited<ReturnType<typeof periksa>>['parameter']): CatatanLengkap => ({
  id, tanggal: m.tanggal, kode: a.kode, nama: a.nama, poin: a.poin, jendelaEskalasiHari: p.jendelaEskalasiHari, poinEskalasi: p.poinEskalasi,
  masaHangusHari: p.masaHangusHari, hariBersih: p.hariBersih, poinTurun: p.poinTurun, status: 'berlaku', void: false,
  suratLangsung: a.suratLangsung, dendaSatuan: a.dendaSatuan, jumlahSatuan: m.jumlahSatuan,
});

/** Apa yang terjadi bila catatan ini berlaku, dihitung per tanggal kejadiannya. */
function rencana(semua: CatatanLengkap[], baru: CatatanLengkap, berlakuSejak: string, tangga: Parameters<typeof harapanSanksi>[2]) {
  const dengan = [...semua.filter((c) => c.id !== baru.id), baru];
  const h = harapanSanksi(dengan, berlakuSejak, tangga);
  const milik = h.find((x) => x.id === baru.id);
  const dihitung = berlakuSejak ? catatanDihitung(dengan, '9999-12-31', berlakuSejak) : [];
  return {
    dihitung: !!milik,
    sebelum: milik?.sebelum ?? 0,
    sesudah: milik?.sesudah ?? 0,
    eskalasi: milik ? eskalasiUntuk(dihitung, baru) : 0,
    sanksi: (milik?.sanksi ?? []) as RencanaSanksi[],
  };
}

export async function pratinjau(input: unknown, ctx: Konteks) {
  const { m, a, tangga, parameter } = await periksa(input, ctx);
  const semua = layak(await bacaCatatan(ctx.db, m.idPenghuni));
  return {
    ...rencana(semua, calon(Number.MAX_SAFE_INTEGER, m, a, parameter), parameter.berlakuSejak, tangga),
    /** Catatan lain yang belum berlaku belum ikut dihitung. */
    menunggu: semua.filter((c) => c.status === 'dicatat' && !c.void).length,
  };
}

export async function catat(input: unknown, oleh: string, ctx: Konteks): Promise<number> {
  const { m, a, parameter: p } = await periksa(input, ctx);
  if (!m.buktiUrl && !m.saksi) throw new GalatAturan('Lampirkan berkas bukti atau isi nama saksi.');
  const kolom: Record<string, InValue> = {
    tanggal: m.tanggal, id_penghuni: m.idPenghuni, jenis: a.nama, deskripsi: m.deskripsi, tindakan: m.tindakan || null, dicatat_oleh: oleh,
    kode: a.kode, poin: a.poin, poin_eskalasi: p.poinEskalasi, jendela_eskalasi_hari: p.jendelaEskalasiHari,
    masa_hangus_hari: p.masaHangusHari, hari_bersih: p.hariBersih, poin_turun: p.poinTurun, surat_langsung: a.suratLangsung,
    jumlah_satuan: m.jumlahSatuan, denda_satuan: a.dendaSatuan, jam: m.jam || null, area: m.area || null,
    bukti_url: m.buktiUrl || null, saksi: m.saksi || null, status: 'dicatat',
  };
  const nama = Object.keys(kolom);
  const r = await ctx.db.execute({
    sql: `INSERT INTO pelanggaran_peraturan (${nama.join(', ')}) VALUES (${nama.map(() => '?').join(', ')})`,
    args: nama.map((k) => kolom[k]),
  });
  return Number(r.lastInsertRowid);
}

function wajibTerbuka(c: Baris) {
  if (c.lama) throw new GalatAturan('Catatan lama tidak punya alur tindak lanjut.');
  if (c.void) throw new GalatAturan('Catatan ini sudah di-void.');
  if (c.status !== 'dicatat') throw new GalatAturan(`Catatan ini sudah ${c.status}.`);
}

export async function beritahu(id: number, ctx: Konteks): Promise<void> {
  await sinkron(ctx);
  const c = await satu(ctx.db, id);
  wajibTerbuka(c);
  if (c.diberitahuPada) throw new GalatAturan('Penghuni sudah ditandai diberitahu.');
  await ctx.db.execute({ sql: 'UPDATE pelanggaran_peraturan SET diberitahu_pada = ? WHERE id = ? AND diberitahu_pada IS NULL', args: [ctx.kini, id] });
}

export async function keberatan(id: number, alasan: string, ctx: Konteks): Promise<void> {
  await sinkron(ctx);
  const c = await satu(ctx.db, id);
  if (c.status === 'berlaku') throw new GalatAturan('Masa keberatan sudah lewat; catatan sudah berlaku.');
  wajibTerbuka(c);
  if (!c.diberitahuPada) throw new GalatAturan('Tandai dulu bahwa penghuni sudah diberitahu.');
  if (c.keberatanPada) throw new GalatAturan('Keberatan sudah dicatat.');
  if (!alasan.trim()) throw new GalatAturan('Isi alasan keberatan.');
  const r = await ctx.db.execute({
    sql: `UPDATE pelanggaran_peraturan SET keberatan_pada = ?, keberatan_alasan = ?
          WHERE id = ? AND status = 'dicatat' AND void_pada IS NULL AND keberatan_pada IS NULL`,
    args: [ctx.kini, alasan.trim().slice(0, 500), id],
  });
  if (!r.rowsAffected) throw new GalatAturan('Status catatan baru saja berubah. Muat ulang halaman.');
}

export async function putuskan(id: number, hasil: 'berlaku' | 'dibatalkan', oleh: string, ctx: Konteks): Promise<void> {
  await sinkron(ctx);
  const c = await satu(ctx.db, id);
  wajibTerbuka(c);
  if (!c.keberatanPada) throw new GalatAturan('Tidak ada keberatan yang menunggu keputusan.');
  if (hasil === 'berlaku') return berlakukan(ctx, id, ctx.kini, oleh);
  const r = await ctx.db.execute({
    sql: `UPDATE pelanggaran_peraturan SET status = 'dibatalkan', diputus_oleh = ?, diputus_pada = ? WHERE id = ? AND status = 'dicatat'`,
    args: [oleh, ctx.kini, id],
  });
  if (!r.rowsAffected) throw new GalatAturan('Status catatan baru saja berubah. Muat ulang halaman.');
}

/** Void: catatan tetap tersimpan dan sanksinya dibatalkan. Dampak ke catatan lain muncul di daftar tinjauan. */
export async function batalkanCatatan(id: number, alasan: string, oleh: string, ctx: Konteks): Promise<void> {
  if (!alasan.trim()) throw new GalatAturan('Isi alasan void.');
  await sinkron(ctx);
  await transaksi(ctx.db, async (tx) => {
    const c = await satu(tx, id);
    if (c.void) throw new GalatAturan('Catatan ini sudah di-void.');
    const bayar = await tx.execute({ sql: 'SELECT 1 FROM sanksi_penghuni WHERE pelanggaran_id = ? AND (dibayar_pada IS NOT NULL OR jurnal_id IS NOT NULL)', args: [id] });
    if (bayar.rows.length) throw new GalatAturan('Denda catatan ini sudah dibayar; koreksi pembayarannya dulu.');
    await tx.execute({ sql: 'UPDATE pelanggaran_peraturan SET void_pada = ?, void_oleh = ?, void_alasan = ? WHERE id = ?', args: [ctx.kini, oleh, alasan.trim().slice(0, 500), id] });
    const sanksi = await tx.execute({ sql: "SELECT id FROM sanksi_penghuni WHERE pelanggaran_id = ? AND status <> 'selesai'", args: [id] });
    for (const x of sanksi.rows) await batalkanTagihanDenda(tx, Number(x.id), alasan, oleh, ctx.kini);
    await tx.execute({ sql: `UPDATE sanksi_penghuni SET status = 'dibatalkan' WHERE pelanggaran_id = ? AND status <> 'selesai'`, args: [id] });
  });
}

async function satuSanksi(db: Client, id: number) {
  const r = await db.execute({ sql: 'SELECT id_penghuni, status, denda, dibayar_pada FROM sanksi_penghuni WHERE id = ?', args: [id] });
  if (!r.rows.length) throw new GalatAturan('Sanksi tidak ditemukan.');
  return r.rows[0];
}

export async function selesaikanSanksi(id: number, ctx: Konteks): Promise<void> {
  const s = await satuSanksi(ctx.db, id);
  if (Number(s.denda) > 0) throw new GalatAturan('Pembayaran denda dicatat di tahap berikutnya, bukan ditandai selesai.');
  if (s.status !== 'belum_dilaksanakan') throw new GalatAturan('Sanksi ini sudah ditutup.');
  await ctx.db.execute({ sql: `UPDATE sanksi_penghuni SET status = 'selesai' WHERE id = ?`, args: [id] });
}

type KeputusanTinjauan =
  | { jenis: 'sanksi'; id: number; batalkan: boolean }
  /** `id` = id catatan. `buat` false = diabaikan (dicatat sebagai sanksi dibatalkan, tidak ditanya lagi). */
  | { jenis: 'kurang'; id: number; sanksiJenis: RencanaSanksi['jenis']; ambang: number; buat: boolean };

export async function tutupTinjauan(x: KeputusanTinjauan, ctx: Konteks): Promise<void> {
  await sinkron(ctx);
  const aturan = await bacaAturan(ctx.db);
  const idPenghuni = x.jenis === 'sanksi' ? teks((await satuSanksi(ctx.db, x.id)).id_penghuni) : (await satu(ctx.db, x.id)).idPenghuni;
  await transaksi(ctx.db, async (tx) => {
    const h = await tinjauan(tx, idPenghuni, aturan);
    if (x.jenis === 'sanksi') {
      if (!h.berlebih.some((b) => b.rowId === x.id)) throw new GalatAturan('Sanksi ini tidak sedang menunggu tinjauan.');
      if (x.batalkan) {
        const bayar = await tx.execute({ sql: 'SELECT 1 FROM sanksi_penghuni WHERE id = ? AND (dibayar_pada IS NOT NULL OR jurnal_id IS NOT NULL)', args: [x.id] });
        if (bayar.rows.length) throw new GalatAturan('Denda sudah dibayar; koreksi pembayarannya dulu.');
        await batalkanTagihanDenda(tx, x.id, 'Sanksi dibatalkan saat tinjauan', 'owner', ctx.kini);
      }
      await tx.execute({ sql: `UPDATE sanksi_penghuni SET ${x.batalkan ? "status = 'dibatalkan'" : 'dipertahankan = 1'} WHERE id = ?`, args: [x.id] });
      return;
    }
    // Hanya yang memang terhitung kurang yang bisa dibuat; nama dan nominal tidak diambil dari permintaan.
    const s = h.kurang.find((k) => k.id === x.id && k.jenis === x.sanksiJenis && k.ambang === x.ambang);
    if (!s) throw new GalatAturan('Sanksi ini tidak lagi tercatat kurang. Muat ulang halaman.');
    await sisipSanksi(tx, idPenghuni, x.id, s, x.buat ? 'belum_dilaksanakan' : 'dibatalkan', x.buat ? jatuhTempo(s.denda, ctx.kini, aturan.parameter.hariBayarDenda) : null, ctx.kini);
  });
}

function isiPesan(templat: string, nilai: Record<string, string>) {
  return templat.replace(/\{(\w+)\}/g, (utuh, k) => nilai[k] ?? utuh);
}

export async function daftar(ctx: Konteks) {
  await sinkron(ctx);
  const { aturan, tangga, parameter } = await bacaAturan(ctx.db);
  const hariIni = ctx.kini.slice(0, 10);
  const [catatan, hunian, hp, sanksi] = await Promise.all([
    bacaCatatan(ctx.db),
    ctx.db.execute('SELECT id_penghuni, nama, no_kamar, tanggal_mulai, tanggal_selesasi FROM occupancy_history ORDER BY nama'),
    ctx.db.execute('SELECT id_penghuni, no_hp FROM active_tenant'),
    ctx.db.execute('SELECT * FROM sanksi_penghuni ORDER BY id'),
  ]);
  const noHp = new Map(hp.rows.map((r) => [teks(r.id_penghuni), teks(r.no_hp)]));
  const batasUlang = Object.fromEntries(aturan.map((a) => [a.kode, a.batasUlang]));

  const penghuni = hunian.rows.map((r) => {
    const id = teks(r.id_penghuni);
    const milik = catatan.filter((c) => c.idPenghuni === id);
    const berpoin = layak(milik);
    const dihitung = parameter.berlakuSejak ? catatanDihitung(berpoin, hariIni, parameter.berlakuSejak) : [];
    const aktif = parameter.berlakuSejak ? poinAktif(berpoin, hariIni, parameter.berlakuSejak) : { total: 0, rincian: [] };
    const tinjau = cocokkan(
      harapanSanksi(berpoin, parameter.berlakuSejak, tangga),
      barisBerlaku(sanksi.rows.filter((s) => teks(s.id_penghuni) === id), berpoin),
    );
    return {
      id,
      nama: teks(r.nama),
      kamar: teks(r.no_kamar),
      masihTinggal: !r.tanggal_selesasi || teks(r.tanggal_selesasi) > hariIni,
      hp: noHp.get(id) ?? '',
      total: aktif.total,
      hangusBerikut: aktif.rincian.map((x) => x.hangusPada).sort()[0] ?? null,
      usulAkhiriSewa: usulAkhiriSewa({ catatan: dihitung, batasUlang, total: aktif.total, tangga }),
      catatan: milik
        .map((c) => {
          let pesanWa: string | null = null;
          if (!c.lama && !c.void && c.status === 'dicatat' && !c.diberitahuPada) {
            const p = rencana(berpoin, { ...c, status: 'berlaku' }, parameter.berlakuSejak, tangga);
            // Teks tingkat hanya dipakai bila memang ada surat; denda per satuan saja tidak boleh berbunyi "pengingat 0 poin".
            const surat = p.sanksi.filter((s) => s.jenis !== 'satuan').sort((a, b) => b.ambang - a.ambang)[0];
            const t = tangga.find((x) => x.ambang === surat?.ambang);
            const denda = p.sanksi.reduce((s, x) => s + x.denda, 0);
            const poin = c.poin + p.eskalasi;
            const polos = `Halo {nama}, pada {tanggal} tercatat: {pelanggaran}.${p.dihitung && poin > 0 ? ' Poin {poin}, total poin aktif {total}.' : ''}`;
            const dasar = isiPesan(t?.pesan || polos, {
              nama: teks(r.nama), pelanggaran: `${c.kode} ${c.nama}`, tanggal: c.tanggal, poin: String(poin),
              total: String(p.sesudah), sanksi: p.sanksi.map((s) => s.nama).join(', ') || '-', denda: rupiah(denda),
            });
            // Denda selalu disebut, walau templat tingkatnya tidak memuat penanda {denda}.
            const sebutDenda = denda > 0 && !dasar.includes(rupiah(denda)) ? ` Denda ${rupiah(denda)}.` : '';
            pesanWa = `${dasar}${sebutDenda} Keberatan dapat disampaikan dalam ${parameter.jamKeberatan} jam sejak pesan ini, disertai bukti.`;
          }
          const status = c.lama ? 'lama' : c.void ? 'void' : c.status;
          return {
            id: c.id, tanggal: c.tanggal, kode: c.kode, nama: c.nama, deskripsi: c.deskripsi, status,
            poin: c.poin + (dihitung.some((d) => d.id === c.id) ? eskalasiUntuk(dihitung, c) : 0),
            buktiUrl: c.buktiUrl, saksi: c.saksi, area: c.area, jam: c.jam,
            diberitahuPada: c.diberitahuPada, keberatanPada: c.keberatanPada, keberatanAlasan: c.keberatanAlasan,
            batasKeberatan: c.diberitahuPada ? tambahJam(c.diberitahuPada, parameter.jamKeberatan) : null,
            voidAlasan: c.voidAlasan, pesanWa,
            kurang: tinjau.kurang.filter((k) => k.id === c.id).map((k) => ({ jenis: k.jenis, ambang: k.ambang, nama: k.nama, denda: k.denda })),
            sanksi: sanksi.rows
              .filter((s) => Number(s.pelanggaran_id) === c.id)
              .map((s) => {
                const lebih = tinjau.berlebih.find((b) => b.rowId === Number(s.id));
                return {
                  id: Number(s.id), nama: teks(s.nama), denda: Number(s.denda), status: teks(s.status), jatuhTempo: mungkin(s.jatuh_tempo),
                  perluDitinjau: !lebih ? null : lebih.pindahKe
                    ? `Tingkat ini sekarang tercapai di catatan #${lebih.pindahKe}. Selama dipertahankan, tidak dibuat lagi di sana.`
                    : 'Tidak lagi didukung riwayat.',
                };
              }),
          };
        })
        .reverse(),
    };
  });

  return {
    berlakuSejak: parameter.berlakuSejak,
    jamKeberatan: parameter.jamKeberatan,
    /** Poin tertinggi di tangga sanksi: panjang meter poin. */
    ambangTertinggi: tangga.at(-1)?.ambang ?? 0,
    aturan: aturan.filter((a) => a.aktif),
    // Penghuni yang sudah keluar hanya tampil bila punya catatan.
    penghuni: penghuni.filter((p) => p.masihTinggal || p.catatan.length),
  };
}

export type DataPelanggaran = Awaited<ReturnType<typeof daftar>>;
export type PenghuniPelanggaran = DataPelanggaran['penghuni'][number];
export type CatatanTampil = PenghuniPelanggaran['catatan'][number];
