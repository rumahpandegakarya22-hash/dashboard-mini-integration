/* Baca dan simpan aturan poin. Parameter `db` diisi tes; aplikasi memakai Turso. */

import type { Client } from '@libsql/client';
import { turso } from '../core/turso';
import type { Aturan, Parameter, TingkatLengkap } from './skema';

/** Penolakan yang pesannya aman ditampilkan ke pengguna. */
export class GalatAturan extends Error {}

const KUNCI: Record<keyof Parameter, string> = {
  masaHangusHari: 'poin_masa_hangus_hari',
  hariBersih: 'poin_hari_bersih',
  poinTurun: 'poin_turun',
  jendelaEskalasiHari: 'poin_jendela_eskalasi_hari',
  poinEskalasi: 'poin_eskalasi',
  jamPemberitahuan: 'poin_jam_pemberitahuan',
  jamKeberatan: 'poin_jam_keberatan',
  jamKeputusan: 'poin_jam_keputusan',
  hariBayarDenda: 'poin_hari_bayar_denda',
  berlakuSejak: 'poin_berlaku_sejak',
};

const teks = (v: unknown) => (v == null ? '' : String(v));
const mungkinAngka = (v: unknown) => (v == null ? null : Number(v));

export async function bacaAturan(db: Client = turso()): Promise<{ aturan: Aturan[]; tangga: TingkatLengkap[]; parameter: Parameter }> {
  const nama = Object.values(KUNCI);
  const [a, t, p] = await Promise.all([
    db.execute(`SELECT * FROM aturan_pelanggaran
                ORDER BY CASE kelompok WHEN 'ringan' THEN 1 WHEN 'sedang' THEN 2 ELSE 3 END, CAST(substr(kode, 2) AS INTEGER), kode`),
    db.execute('SELECT * FROM tangga_sanksi ORDER BY ambang'),
    db.execute({ sql: `SELECT key, value FROM app_config WHERE key IN (${nama.map(() => '?').join(',')})`, args: nama }),
  ]);
  const nilai = new Map(p.rows.map((r) => [teks(r.key), teks(r.value)]));
  const parameter = Object.fromEntries(
    Object.entries(KUNCI).map(([k, kunci]) => [k, k === 'berlakuSejak' ? nilai.get(kunci) ?? '' : Number(nilai.get(kunci))]),
  ) as unknown as Parameter;
  // Angka hilang berarti migrasi belum lengkap; jangan diam-diam dianggap 0.
  if (Object.values(parameter).some((v) => typeof v === 'number' && !Number.isFinite(v))) {
    throw new Error('Angka umum poin belum lengkap di app_config (jalankan migrasi 040).');
  }
  return {
    aturan: a.rows.map((r) => ({
      kode: teks(r.kode), nama: teks(r.nama), kelompok: teks(r.kelompok) as Aturan['kelompok'], poin: Number(r.poin),
      bukti: teks(r.bukti), dendaSatuan: Number(r.denda_satuan), satuan: r.satuan == null ? null : teks(r.satuan),
      suratLangsung: mungkinAngka(r.surat_langsung), batasUlang: mungkinAngka(r.batas_ulang), aktif: Number(r.aktif) === 1,
    })),
    tangga: t.rows.map((r) => ({
      ambang: Number(r.ambang), nama: teks(r.nama), denda: Number(r.denda), tindakan: teks(r.tindakan),
      pesan: teks(r.pesan), akhiriSewa: Number(r.akhiri_sewa) === 1,
    })),
    parameter,
  };
}

/** `baru` = form tambah: kode yang sudah ada ditolak supaya aturan lama tidak tertimpa tanpa sengaja. */
export async function simpanAturan(a: Aturan, db: Client = turso(), baru = false): Promise<void> {
  if (a.suratLangsung != null) {
    const ada = await db.execute({ sql: 'SELECT 1 FROM tangga_sanksi WHERE ambang = ?', args: [a.suratLangsung] });
    if (!ada.rows.length) throw new GalatAturan(`Surat langsung menunjuk tingkat ${a.suratLangsung} yang tidak ada di tangga sanksi.`);
  }
  if (baru) {
    const ada = await db.execute({ sql: 'SELECT 1 FROM aturan_pelanggaran WHERE kode = ?', args: [a.kode] });
    if (ada.rows.length) throw new GalatAturan(`Kode ${a.kode} sudah ada. Pilih kode lain.`);
  }
  await db.execute({
    sql: `INSERT INTO aturan_pelanggaran (kode, nama, kelompok, poin, bukti, denda_satuan, satuan, surat_langsung, batas_ulang, aktif)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(kode) DO UPDATE SET nama = excluded.nama, kelompok = excluded.kelompok, poin = excluded.poin,
            bukti = excluded.bukti, denda_satuan = excluded.denda_satuan, satuan = excluded.satuan,
            surat_langsung = excluded.surat_langsung, batas_ulang = excluded.batas_ulang, aktif = excluded.aktif`,
    args: [a.kode, a.nama, a.kelompok, a.poin, a.bukti, a.dendaSatuan, a.satuan || null, a.suratLangsung, a.batasUlang, a.aktif ? 1 : 0],
  });
}

export async function simpanTingkat(t: TingkatLengkap, db: Client = turso(), baru = false): Promise<void> {
  if (baru) {
    const ada = await db.execute({ sql: 'SELECT 1 FROM tangga_sanksi WHERE ambang = ?', args: [t.ambang] });
    if (ada.rows.length) throw new GalatAturan(`Tingkat ${t.ambang} sudah ada. Ubah dari daftarnya.`);
  }
  await db.execute({
    sql: `INSERT INTO tangga_sanksi (ambang, nama, denda, tindakan, pesan, akhiri_sewa) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(ambang) DO UPDATE SET nama = excluded.nama, denda = excluded.denda, tindakan = excluded.tindakan,
            pesan = excluded.pesan, akhiri_sewa = excluded.akhiri_sewa`,
    args: [t.ambang, t.nama, t.denda, t.tindakan, t.pesan, t.akhiriSewa ? 1 : 0],
  });
}

export async function hapusTingkat(ambang: number, db: Client = turso()): Promise<void> {
  const pakai = await db.execute({ sql: 'SELECT kode FROM aturan_pelanggaran WHERE surat_langsung = ? ORDER BY id', args: [ambang] });
  if (pakai.rows.length) {
    throw new GalatAturan(`Tingkat ${ambang} dipakai sebagai surat langsung oleh ${pakai.rows.map((r) => teks(r.kode)).join(', ')}. Ubah aturan itu dulu.`);
  }
  const r = await db.execute({ sql: 'DELETE FROM tangga_sanksi WHERE ambang = ?', args: [ambang] });
  if (!r.rowsAffected) throw new GalatAturan(`Tingkat ${ambang} tidak ditemukan.`);
}

export async function simpanParameter(p: Parameter, oleh: string, db: Client = turso()): Promise<void> {
  await db.batch(
    (Object.keys(KUNCI) as (keyof Parameter)[]).map((k) => ({
      sql: `INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      args: [KUNCI[k], String(p[k]), oleh],
    })),
    'write',
  );
}
