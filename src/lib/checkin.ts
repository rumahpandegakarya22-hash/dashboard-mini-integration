import { turso } from '@/lib/core/turso';
import { invalidateTenantsCache } from '@/lib/master';
import { selaraskanStatusKamar } from '@/lib/kamar-maintenance';
import { salinDariTemanRara } from '@/lib/teman-rara-checkin';
import { salinBarangKePenghuni } from '@/lib/barang-tambahan';
import { tautkanDp } from '@/lib/tautkan-dp';
import { salinDataLahir } from '@/lib/data-lahir';

type HasilCheckin = { ok: true; warning?: string } | { ok: false; status: number; error: string };

/** Check-in satu booking: syarat inspeksi disetujui + booking Konfirmasi. Trigger DB membuat data penghuni. */
export async function checkinBooking(no_booking: string): Promise<HasilCheckin> {
  // Ambil id_penghuni untuk cek status inspeksi
  const bookingRes = await turso().execute({
    sql: `SELECT COALESCE(NULLIF(id_penghuni, ''), no_booking) AS kunci, kamar_no FROM booking WHERE no_booking = ?`,
    args: [no_booking],
  });
  if (bookingRes.rows.length === 0) {
    return { ok: false, status: 404, error: 'Booking tidak ditemukan' };
  }
  const id_penghuni = bookingRes.rows[0].kunci as string;
  const kamarNo = String(bookingRes.rows[0].kamar_no ?? '');

  // Validasi: inspeksi harus sudah disetujui
  const kkRes = await turso().execute({
    sql: `SELECT status_checkin FROM kondisi_kamar WHERE id_penghuni = ? ORDER BY id DESC LIMIT 1`,
    args: [id_penghuni],
  });
  const statusCheckin = kkRes.rows[0]?.status_checkin as string | undefined;
  if (statusCheckin !== 'Disetujui') {
    return { ok: false, status: 400, error: 'Inspeksi belum disetujui' };
  }

  // Update status_booking ke Check-in
  const updateRes = await turso().execute({
    sql: `UPDATE booking
          SET status_booking = 'Check-in'
          WHERE no_booking = ?
            AND status_booking = 'Konfirmasi'`,
    args: [no_booking],
  });
  if (updateRes.rowsAffected === 0) {
    return { ok: false, status: 409, error: 'Booking harus berstatus Konfirmasi untuk check-in.' };
  }

  // Trigger sudah membuat id_penghuni (KTD-...). Pindahkan kunci inspeksi dari no_booking
  // ke id itu supaya Pre-Check Out menemukan data kondisi awal.
  if (id_penghuni === no_booking) {
    await turso().execute({
      sql: `UPDATE kondisi_kamar
            SET id_penghuni = (SELECT id_penghuni FROM booking WHERE no_booking = ?)
            WHERE id_penghuni = ?
              AND (SELECT id_penghuni FROM booking WHERE no_booking = ?) IS NOT NULL`,
      args: [no_booking, no_booking, no_booking],
    });
  }

  // Trigger DB hanya membuat occupancy_history & active_tenant. Sisanya dikerjakan di sini,
  // sama seperti jalur check-in Edit Data: salin tambahan listrik, set kamar Terisi, bersihkan cache.
  const db = turso();
  const warnings: string[] = [];
  try {
    const w = await salinDariTemanRara(no_booking);
    if (w) warnings.push(w);
  } catch (e) {
    console.error('[daftar-booking] gagal salin data Teman Rara:', e instanceof Error ? e.message : e);
    warnings.push('Data pendaftaran Teman Rara gagal disalin ke penghuni — lengkapi manual di Ubah Data Penghuni.');
  }
  await salinDataLahir(db, no_booking).catch((e) => {
    console.error('[daftar-booking] gagal salin data lahir:', e instanceof Error ? e.message : e);
    warnings.push('Tempat/tanggal lahir gagal disalin ke penghuni.');
  });
  await salinBarangKePenghuni(no_booking).catch((e) => {
    console.error('[daftar-booking] gagal salin barang tambahan:', e instanceof Error ? e.message : e);
    warnings.push('Nama barang tambahan gagal disalin ke penghuni — isi manual di Ubah Data Penghuni.');
  });
  try {
    const w = await tautkanDp(db, no_booking);
    if (w) warnings.push(w);
  } catch (e) {
    console.error('[daftar-booking] gagal tautkan DP:', e instanceof Error ? e.message : e);
    warnings.push('Invoice DP gagal ditautkan ke penghuni, jadi belum muncul di Riwayat Pembayaran.');
  }
  try {
    await db.batch(
      [
        {
          sql: `UPDATE occupancy_history SET tambahan_listrik = (SELECT tambahan_listrik FROM booking WHERE no_booking = ?)
                WHERE id_penghuni = (SELECT id_penghuni FROM booking WHERE no_booking = ?) AND tambahan_listrik IS NULL`,
          args: [no_booking, no_booking],
        },
        {
          sql: `UPDATE active_tenant SET tambahan_listrik = (SELECT tambahan_listrik FROM booking WHERE no_booking = ?)
                WHERE id_penghuni = (SELECT id_penghuni FROM booking WHERE no_booking = ?) AND tambahan_listrik IS NULL`,
          args: [no_booking, no_booking],
        },
        // Kendaraan dari isian booking ikut ke penghuni (hanya bila belum terisi).
        {
          sql: `UPDATE occupancy_history SET nopol = (SELECT nopol FROM booking WHERE no_booking = ?),
                       nama_kendaraan = (SELECT nama_kendaraan FROM booking WHERE no_booking = ?)
                WHERE id_penghuni = (SELECT id_penghuni FROM booking WHERE no_booking = ?) AND nopol IS NULL`,
          args: [no_booking, no_booking, no_booking],
        },
        {
          sql: `UPDATE active_tenant SET nopol = (SELECT nopol FROM booking WHERE no_booking = ?),
                       nama_kendaraan = (SELECT nama_kendaraan FROM booking WHERE no_booking = ?)
                WHERE id_penghuni = (SELECT id_penghuni FROM booking WHERE no_booking = ?) AND nopol IS NULL`,
          args: [no_booking, no_booking, no_booking],
        },
      ],
      'write'
    );
  } catch (e) {
    console.error('[daftar-booking] gagal salin tambahan listrik:', e instanceof Error ? e.message : e);
    warnings.push('Tambahan listrik gagal disalin ke penghuni — isi manual di Ubah Data Penghuni.');
  }
  try {
    if (kamarNo) await selaraskanStatusKamar(kamarNo); // Terisi, kecuali kamar masih Maintenance
  } catch (e) {
    console.error('[daftar-booking] gagal set status kamar:', e instanceof Error ? e.message : e);
    warnings.push(`Status kamar ${kamarNo} gagal diselaraskan — cek di halaman Status Kamar.`);
  }
  await invalidateTenantsCache().catch(() => undefined);

  return { ok: true, warning: warnings.join(' ') || undefined };
}
