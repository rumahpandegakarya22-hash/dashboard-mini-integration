/* Penelusuran riwayat untuk tindak lanjut: sanksi apa yang didukung tiap catatan, dan apa bedanya dengan
   sanksi yang benar-benar tersimpan. Daftar tinjauan selalu dihitung dari keduanya, tidak disimpan. Murni. */

import { catatanDihitung, poinAktif, sanksiBaru, type Catatan, type RencanaSanksi, type Tingkat } from './hitung';

export interface CatatanLengkap extends Catatan {
  nama: string;
  suratLangsung: number | null;
  dendaSatuan: number;
  jumlahSatuan: number;
  /** Salinan tangga saat berlaku; kosong = memakai tangga yang diberikan. */
  tangga?: Tingkat[] | null;
}

export type SanksiCatatan = RencanaSanksi & { id: number };

/**
 * Total sebelum dan sesudah tiap catatan beserta sanksinya, dihitung per tanggal kejadian.
 * `berlakuSejak` kosong = poin belum diberlakukan: tidak ada yang dihitung.
 */
export function harapanSanksi(catatan: CatatanLengkap[], berlakuSejak: string, tangga: Tingkat[]) {
  if (!berlakuSejak) return [];
  const urut = catatanDihitung(catatan, '9999-12-31', berlakuSejak) as CatatanLengkap[];
  return urut.map((c, i) => {
    const sebelum = poinAktif(urut.slice(0, i), c.tanggal, berlakuSejak).total;
    const sesudah = poinAktif(urut.slice(0, i + 1), c.tanggal, berlakuSejak).total;
    const sanksi: SanksiCatatan[] = sanksiBaru({
      sebelum, sesudah, tangga: c.tangga ?? tangga,
      suratLangsung: c.suratLangsung, dendaSatuan: c.dendaSatuan, jumlahSatuan: c.jumlahSatuan, namaPelanggaran: c.nama,
    }).map((s) => ({ ...s, id: c.id }));
    return { id: c.id, sebelum, sesudah, sanksi };
  });
}

export interface BarisSanksi {
  rowId: number;
  id: number;
  jenis: RencanaSanksi['jenis'];
  ambang: number;
  status: string;
  dipertahankan: boolean;
}

const kunci = (s: { id: number; jenis: string; ambang: number }) => `${s.id}|${s.jenis}|${s.ambang}`;

/**
 * `berlebih` = sanksi tersimpan yang tidak didukung riwayat dan belum ditinjau. `kurang` = sanksi yang didukung
 * riwayat tetapi tidak punya baris (baris dibatalkan = sudah diputuskan, tidak dianggap kurang).
 * Satu sanksi tingkat yang tersimpan di catatan lain menutup satu tingkat yang sama: surat dan denda yang sama
 * tidak pernah dibuat dua kali selama baris lamanya belum dibatalkan.
 */
export function cocokkan(harapan: ReturnType<typeof harapanSanksi>, baris: BarisSanksi[]) {
  const harus = harapan.flatMap((x) => x.sanksi);
  const punyaBaris = new Set(baris.map(kunci));
  const didukung = new Set(harus.map(kunci));
  const tanpaBaris = harus.filter((s) => !punyaBaris.has(kunci(s)));
  const tertutup = new Set<SanksiCatatan>();
  const berlebih: (BarisSanksi & { pindahKe: number | null })[] = [];
  const liar = baris
    .filter((b) => b.status !== 'dibatalkan' && !didukung.has(kunci(b)))
    .sort((a, b) => Number(b.dipertahankan) - Number(a.dipertahankan) || a.rowId - b.rowId);
  for (const b of liar) {
    const ganti = b.jenis === 'tangga' ? tanpaBaris.find((k) => k.jenis === 'tangga' && k.ambang === b.ambang && !tertutup.has(k)) : undefined;
    if (ganti) tertutup.add(ganti);
    if (!b.dipertahankan) berlebih.push({ ...b, pindahKe: ganti?.id ?? null });
  }
  return { berlebih, kurang: tanpaBaris.filter((k) => !tertutup.has(k)) };
}

const tambahJam = (waktu: string, jam: number) =>
  new Date(Date.parse(`${waktu.replace(' ', 'T')}:00Z`) + jam * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

/** Waktu catatan mulai berlaku dengan sendirinya, atau null bila belum / tidak bisa berlaku otomatis. */
export function jatuhBerlaku(
  c: { status: Catatan['status']; void: boolean; diberitahuPada: string | null; keberatanPada: string | null },
  jamKeberatan: number,
  kini: string,
): string | null {
  if (c.status !== 'dicatat' || c.void || !c.diberitahuPada || c.keberatanPada) return null;
  const batas = tambahJam(c.diberitahuPada, jamKeberatan);
  return kini >= batas ? batas : null;
}

export { tambahJam };
