import { bukuBaru } from '@/lib/laporan/sumber';

/** Modul pencatatan keuangan lama. Saat buku baru aktif semuanya diganti menu Keuangan. */
export const MODUL_LAMA = ['pembayaran-sewa', 'pendapatan-non-sewa', 'aktivitas-finansial', 'pengeluaran'];

export const modulLama = (id: string): boolean => bukuBaru() && MODUL_LAMA.includes(id);

export const PESAN_MODUL_LAMA = 'Menu ini sudah diganti menu Keuangan.';
