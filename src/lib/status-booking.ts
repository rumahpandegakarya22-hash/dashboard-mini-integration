/** Ejaan status_booking yang dipakai tabel `booking` & dicocokkan trigger (perbandingan teks SQLite case-sensitive).
 *  Dropdown setting masih mewarisi ejaan sheet "Check-In"/"Check-Out"; tanpa penyeragaman trigger tidak jalan. */
const STATUS_BOOKING_DB: Record<string, string> = {
  'check-in': 'Check-in',
  'check-out': 'Check-out',
  konfirmasi: 'Konfirmasi',
  pending: 'Pending',
  dibatalkan: 'Dibatalkan'
};

export function normalizeStatusBooking(v: string): string {
  return STATUS_BOOKING_DB[v.trim().toLowerCase()] ?? v.trim();
}

/** Untuk Edit Data: check-in dan check-out punya SOP sendiri, jadi tidak boleh diubah dari sini. */
export function cekUbahStatus(lama: string, baru: string): void {
  if (baru === 'Check-in' && lama !== 'Check-in') {
    throw new Error('Status Check-in tidak bisa diatur dari Edit Data. Check-in lewat Daftar Booking setelah SOP Check-in (Pre-Check In Form dan Approval Check-in) selesai.');
  }
  if (baru === 'Check-out' && lama !== 'Check-out') {
    throw new Error('Status Check-out tidak bisa diatur dari Edit Data. Gunakan modul Checkout setelah Pre-Check Out disetujui.');
  }
}
