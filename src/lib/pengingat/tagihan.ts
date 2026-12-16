/* Pengingat jatuh tempo: pengelompokan tagihan dan teks draft WhatsApp. Murni, tanpa akses DB. */
import { digits } from '../dashboard/format';
import { formatTanggal } from '../draft-info/render';
import { tambahBulan } from '../jurnal';
import type { Role } from '../core/roles';
import { barisRekening, type Rekening } from './rekening';
import { MEREK } from '@/config/merek';

export type Tahap = 'terlambat' | 'jatuh_tempo' | 'pengingat';
export const URUTAN_TAHAP: Tahap[] = ['terlambat', 'jatuh_tempo', 'pengingat'];
export const JUDUL_TAHAP: Record<Tahap, string> = { terlambat: 'Terlambat', jatuh_tempo: 'Jatuh Tempo', pengingat: 'Pengingat' };

export interface BarisTagihan {
  idPenghuni: string;
  nama: string;
  panggilan: string;
  noKamar: string;
  tipe: string;
  noHp: string;
  /** ISO YYYY-MM-DD: akhir periode sewa yang sudah dibayar. */
  jatuhTempo: string;
  /** Lama sewa invoice terakhir, dipakai untuk periode berikutnya. */
  bulan: number;
  /** Sisa periode berikutnya yang sudah ditagih dan dicicil (buku baru). */
  sisa?: number;
  /** Nomor invoice yang dicicil; jatuhTempo lalu berarti jatuh tempo cicilannya. */
  cicilan?: string;
  /** Jatah cicilan yang jatuh tempo, bila tagihannya berjadwal. */
  nominalCicilan?: number;
}

/** Satu penghuni bisa punya pengingat sewa dan beberapa cicilan sekaligus. */
export const idPengingat = (t: Pick<BarisTagihan, 'idPenghuni' | 'cicilan'>) => (t.cicilan ? `${t.idPenghuni}|${t.cicilan}` : t.idPenghuni);

export interface Tagihan extends BarisTagihan {
  tahap: Tahap;
  /** Hari ini dikurangi jatuh tempo. */
  selisih: number;
}

/** Status Kamar (Maintenance): Owner dan Operasional. */
export const bolehBukaStatusKamar = (role: Role): boolean => role === 'owner' || role === 'operasional';

/** Tagihan sewa: Owner dan Admin. */
export const bolehLihatPengingat = (role: Role): boolean => role === 'owner' || role === 'admin';

export function tahapDari(selisih: number): Tahap | null {
  if (selisih >= 7) return 'terlambat';
  if (selisih >= 0) return 'jatuh_tempo';
  return selisih >= -3 ? 'pengingat' : null;
}

export function susunDaftar(baris: BarisTagihan[], hariIni: string): Record<Tahap, Tagihan[]> {
  const hasil: Record<Tahap, Tagihan[]> = { terlambat: [], jatuh_tempo: [], pengingat: [] };
  for (const b of baris) {
    // Date.parse atas tanggal tanpa jam = UTC, jadi selisihnya selalu kelipatan 24 jam.
    const selisih = Math.round((Date.parse(hariIni) - Date.parse(b.jatuhTempo)) / 86_400_000);
    const tahap = tahapDari(selisih);
    if (tahap) hasil[tahap].push({ ...b, tahap, selisih });
  }
  // Paling lama telat di atas; di Pengingat artinya yang paling dekat jatuh tempo.
  for (const t of URUTAN_TAHAP) hasil[t].sort((a, b) => b.selisih - a.selisih || Number(a.noKamar) - Number(b.noKamar));
  return hasil;
}

export function keterangan({ selisih }: Pick<Tagihan, 'selisih'>): string {
  if (selisih === 0) return 'Hari ini';
  return selisih > 0 ? `Lewat ${selisih} hari` : `${-selisih} hari lagi`;
}

const PEMBUKA: Record<Tahap, (kamar: string, hari: number) => string> = {
  pengingat: (k, n) => `Sekedar mengingatkan, tagihan sewa kamar ${k} akan jatuh tempo ${n} hari lagi:`,
  jatuh_tempo: (k) => `Sekedar mengingatkan, tagihan sewa kamar ${k} sudah jatuh tempo:`,
  terlambat: (k, n) => `Sekedar mengingatkan, tagihan sewa kamar ${k} sudah lewat ${n} hari dari jatuh tempo. Mohon segera diselesaikan ya:`
};

function draftCicilan(t: Tagihan, rekening: Rekening): string {
  const n = Math.abs(t.selisih);
  const pembuka: Record<Tahap, string> = {
    pengingat: `akan jatuh tempo ${n} hari lagi`,
    jatuh_tempo: 'sudah jatuh tempo',
    terlambat: `sudah lewat ${n} hari dari jatuh tempo. Mohon segera diselesaikan ya`
  };
  return [
    `Halo Kak ${t.panggilan || t.nama} 😊`,
    '',
    `Sekedar mengingatkan, cicilan kamar ${t.noKamar} ${pembuka[t.tahap]}:`,
    '',
    `👤 Nama : ${t.nama}`,
    `🚪 Kamar : ${t.noKamar}${t.tipe ? ` (${t.tipe})` : ''}`,
    `🧾 Invoice : ${t.cicilan}`,
    `📅 Jatuh tempo cicilan : ${formatTanggal(t.jatuhTempo, false)}`,
    ...(t.nominalCicilan ? [`💵 Nominal cicilan : Rp ${t.nominalCicilan.toLocaleString('id-ID')}`] : []),
    `💳 Sisa tagihan : Rp ${(t.sisa ?? 0).toLocaleString('id-ID')}`,
    '',
    'Pembayaran dapat melalui:',
    barisRekening(rekening),
    '',
    'Mohon konfirmasi setelah transfer ya 🙏',
    '',
    'Terima kasih!',
    'Salam,',
    'Admin ' + MEREK.nama
  ].join('\n');
}

/** Template #22 "Pengingat Pembayaran Bulanan" dari dokumen Draft Informasi Admin, tanpa nominal. */
export function susunDraft(t: Tagihan, rekening: Rekening): string {
  if (t.cicilan) return draftCicilan(t, rekening);
  const awal = formatTanggal(t.jatuhTempo, false);
  return [
    `Halo Kak ${t.panggilan || t.nama} 😊`,
    '',
    PEMBUKA[t.tahap](t.noKamar, Math.abs(t.selisih)),
    '',
    `👤 Nama : ${t.nama}`,
    `🚪 Kamar : ${t.noKamar}${t.tipe ? ` (${t.tipe})` : ''}`,
    `📅 Jatuh tempo : ${awal}`,
    `🗓️ Periode sewa berikutnya : ${awal} s.d. ${formatTanggal(tambahBulan(t.jatuhTempo, t.bulan), false)}`,
    ...(t.sisa ? [`💳 Sisa tagihan : Rp ${t.sisa.toLocaleString('id-ID')}`] : []),
    '',
    'Pembayaran dapat melalui:',
    barisRekening(rekening),
    '',
    'Mohon konfirmasi setelah transfer ya 🙏',
    '',
    'Terima kasih!',
    'Salam,',
    'Admin ' + MEREK.nama
  ].join('\n');
}

/** Nomor siap pakai wa.me; '' bila bukan nomor HP Indonesia yang masuk akal. */
export function nomorWa(noHp: string): string {
  const n = digits(noHp);
  return /^62\d{8,13}$/.test(n) ? n : '';
}
