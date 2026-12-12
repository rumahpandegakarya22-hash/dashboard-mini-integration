/** Lanjutan Approval inspeksi: check-in / checkout jalan sendiri. Mengembalikan pesan untuk admin. */
import { turso } from './core/turso';
import { writeAudit } from './core/audit';
import type { SessionUser } from './core/auth';
import { getActiveTenants, invalidateTenantsCache } from './master';
import { checkinBooking } from './checkin';
import { computeCheckoutDefaults } from './modules/handlers/checkout-lookup';
import { submitCheckout } from './modules/handlers/checkout';

export async function checkinSetelahInspeksi(kondisiId: number): Promise<string> {
  const r = await turso().execute({
    sql: `SELECT b.no_booking, b.status_booking FROM kondisi_kamar kk
          JOIN booking b ON COALESCE(NULLIF(b.id_penghuni, ''), b.no_booking) = kk.id_penghuni
          WHERE kk.id = ? ORDER BY b.tanggal_booking DESC LIMIT 1`,
    args: [kondisiId]
  });
  const b = r.rows[0];
  if (!b) return 'Disetujui. Booking tidak ditemukan, jadi check-in tidak dijalankan.';
  if (b.status_booking === 'Check-in') return 'Disetujui. Penghuni sudah berstatus Check-in.';
  if (b.status_booking !== 'Konfirmasi') {
    return `Disetujui, tapi booking masih ${b.status_booking}. Konfirmasi booking dulu, lalu klik Check-in di Daftar Booking.`;
  }
  const hasil = await checkinBooking(String(b.no_booking));
  if (!hasil.ok) return `Disetujui, tapi check-in gagal: ${hasil.error}`;
  return ['Disetujui dan penghuni sudah Check-in.', hasil.warning].filter(Boolean).join(' ');
}

export async function checkoutSetelahInspeksi(kondisiId: number, user: SessionUser): Promise<string> {
  const db = turso();
  const r = await db.execute({
    sql: `SELECT id_penghuni, tanggal_cek_akhir, catatan_akhir,
                 ${Array.from({ length: 26 }, (_, i) => `item${String(i + 1).padStart(2, '0')}_akhir`).join(', ')}
          FROM kondisi_kamar WHERE id = ?`,
    args: [kondisiId]
  });
  const kk = r.rows[0];
  await invalidateTenantsCache();
  const tenant = kk && (await getActiveTenants()).find((t) => t.id === String(kk.id_penghuni));
  if (!tenant) return 'Disetujui. Penghuni tidak ada di daftar aktif, jadi checkout tidak dijalankan.';

  const tanggalCheckout = String(kk.tanggal_cek_akhir ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const d = await computeCheckoutDefaults(tenant.label, tanggalCheckout);
  // Nominal tunggakan tidak bisa dihitung dan tidak boleh ditebak: kasus itu tetap diisi manual.
  if (d.adaTunggakan !== 'Tidak') {
    const sebab = d.adaTunggakan === 'Ya' ? 'penghuni punya tunggakan' : 'tunggakan tidak bisa dihitung';
    return `Disetujui, tapi checkout tidak otomatis karena ${sebab}. Selesaikan lewat modul Checkout.`;
  }

  const temuan = Object.entries(kk).filter(([k]) => /^item\d\d_akhir$/.test(k)).map(([, v]) => v);
  const kondisiKamar = temuan.includes('Rusak') ? 'Rusak' : temuan.includes('Perlu Perbaikan') ? 'Perlu Perbaikan' : 'Baik';
  const requestId = `checkout-otomatis-${kondisiId}`;
  const hasil = await submitCheckout(
    { tanggalCheckout, penghuni: tenant.label, tglMasuk: d.tglMasuk, adaTunggakan: 'Tidak', kondisiKamar, catatanKerusakan: String(kk.catatan_akhir ?? '') },
    { user, requestId }
  );
  await writeAudit({ requestId, user, moduleId: 'checkout', action: 'CREATE', target: hasil.target, newData: hasil.data, durationSec: 0, status: 'sukses' });
  return ['Disetujui dan penghuni sudah Checkout.', hasil.warning].filter(Boolean).join(' ');
}
