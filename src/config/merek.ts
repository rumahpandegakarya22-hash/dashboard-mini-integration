/**
 * Identitas usaha per pembeli. Diisi lewat env (lihat env.template); satu instalasi = satu usaha.
 * Tiap variabel WAJIB ditulis sebagai `process.env.NEXT_PUBLIC_...` literal: Next hanya menanamkan
 * nilai ke bundel klien untuk akses literal, bukan `process.env[nama]`.
 * Awalan ID harus sama dengan yang dipakai trigger database (scripts/setup-pembeli.ts); jangan diubah setelah ada data.
 */
const isi = (v: string | undefined, d: string) => v?.trim() || d;

const nama = isi(process.env.NEXT_PUBLIC_NAMA_KOST, 'Kost');

export const MEREK = {
  nama,
  namaLengkap: isi(process.env.NEXT_PUBLIC_NAMA_KOST_LENGKAP, nama),
  namaPendek: isi(process.env.NEXT_PUBLIC_NAMA_KOST_PENDEK, nama),
  alamat: isi(process.env.NEXT_PUBLIC_ALAMAT_KOST, ''),
  telepon: isi(process.env.NEXT_PUBLIC_TELEPON_KOST, ''),
  emailKontak: isi(process.env.NEXT_PUBLIC_EMAIL_KONTAK, ''),
  awalanId: isi(process.env.NEXT_PUBLIC_AWALAN_ID, 'KOS').toUpperCase(),
  /** Integrasi aplikasi penghuni Teman Rara (produk terpisah). Mati bila bukan "1". */
  temanRara: process.env.NEXT_PUBLIC_TEMAN_RARA === '1'
} as const;
