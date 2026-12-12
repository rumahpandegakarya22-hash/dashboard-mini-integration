import { getTenantByLabel, getTanggalMasukByKamar } from '../../master';
import { turso } from '../../core/turso';
import { toISODateFlexible } from '../../core/validate';
import { hitungTunggakan } from '../../tunggakan';
import type { AutoFillHandler } from '../types';
import { fmtTanggal } from '../../format-tanggal';

const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

interface CheckoutDefaults {
  tglMasuk: string; // '' kalau tidak ditemukan otomatis
  adaTunggakan: 'Ya' | 'Tidak' | ''; // '' = tidak bisa dihitung (tidak ada riwayat pembayaran)
  nominalTunggakan: number;
  pengembalianDeposit: number; // dari keputusan Approval Check-out
  note: string; // penjelasan/langkah manual, '' kalau semua lengkap
}

/** Default form Checkout dari data yang sudah ada. Yang tidak bisa dihitung dikosongkan dan diberi catatan. */
export async function computeCheckoutDefaults(penghuniLabel: string, tanggalCheckoutISO: string): Promise<CheckoutDefaults> {
  const tenant = await getTenantByLabel(penghuniLabel);
  if (!tenant) {
    return { tglMasuk: '', adaTunggakan: '', nominalTunggakan: 0, pengembalianDeposit: 0, note: `Penghuni "${penghuniLabel}" tidak ditemukan di Database Penghuni.` };
  }

  const notes: string[] = [];

  // --- Tgl Masuk (opsional: kolom "Tanggal Masuk" di Database Penghuni → DATA) ---
  const tglMasukMap = await getTanggalMasukByKamar();
  const rawMasuk = tglMasukMap[tenant.kamar];
  const tglMasuk = rawMasuk ? toISODateFlexible(rawMasuk) : null;
  if (!tglMasuk) {
    notes.push(
      'Tgl Masuk tidak ditemukan otomatis — tambahkan kolom "Tanggal Masuk" (per No Kamar) di sheet Database Penghuni → DATA, atau isi manual di form ini.'
    );
  }

  // --- Tunggakan: sewa lewat jatuh tempo + denda pelanggaran belum dibayar (lib/tunggakan). ---
  let adaTunggakan: 'Ya' | 'Tidak' | '' = '';
  let nominalTunggakan = 0;
  try {
    const t = await hitungTunggakan(tenant.id, tanggalCheckoutISO);
    nominalTunggakan = t.total;
    if (!t.sewaTerhitung) {
      notes.push(`Tidak ada riwayat pembayaran sewa untuk ${tenant.id} — tunggakan sewa cek manual.${t.denda ? ` Denda belum dibayar ${rupiah(t.denda)}.` : ''}`);
    } else {
      adaTunggakan = t.total > 0 ? 'Ya' : 'Tidak';
      if (t.total > 0) notes.push(`Tunggakan: sewa ${rupiah(t.sewa)} (${t.hari} hari sejak ${fmtTanggal(t.lunasSampai!)}) + denda ${rupiah(t.denda)}.`);
    }
  } catch (e: any) {
    console.error('[checkout-lookup] gagal hitung tunggakan:', e?.message);
    notes.push('Gagal menghitung tunggakan — cek manual.');
  }

  // --- Status approval inspeksi check-out + deposit yang disetujui ---
  let pengembalianDeposit = 0;
  try {
    const res = await turso().execute({
      sql: `SELECT status_checkout, deposit_dikembalikan FROM kondisi_kamar
            WHERE id_penghuni = ? ORDER BY id DESC LIMIT 1`,
      args: [tenant.id]
    });
    const st = res.rows[0]?.status_checkout ? String(res.rows[0].status_checkout) : 'belum ada';
    if (st !== 'Disetujui') {
      notes.push(`PERHATIAN: inspeksi check-out belum disetujui (status: ${st}). Checkout akan ditolak sampai Approval Check-out selesai.`);
    } else {
      pengembalianDeposit = Number(res.rows[0].deposit_dikembalikan ?? 0) || 0;
    }
  } catch (e: any) {
    console.error('[checkout-lookup] gagal baca status approval:', e?.message);
    notes.push('Gagal membaca status approval inspeksi check-out.');
  }

  return { tglMasuk: tglMasuk || '', adaTunggakan, nominalTunggakan, pengembalianDeposit, note: notes.join(' ') };
}

export const autoFillCheckout: AutoFillHandler = async (values) => {
  const penghuni = String(values.penghuni ?? '').trim();
  const tanggalCheckout = String(values.tanggalCheckout ?? '').trim();
  if (!penghuni || !tanggalCheckout) return { fields: {} as Record<string, string> };
  const d = await computeCheckoutDefaults(penghuni, tanggalCheckout);
  return {
    fields: {
      tglMasuk: d.tglMasuk,
      adaTunggakan: d.adaTunggakan,
      nominalTunggakan: d.nominalTunggakan ? String(d.nominalTunggakan) : '',
      pengembalianDeposit: String(d.pengembalianDeposit)
    },
    note: d.note || undefined
  };
};
