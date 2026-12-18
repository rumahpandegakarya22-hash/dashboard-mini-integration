import type { InputKelayakan } from './tipe';
import { SKENARIO_BAWAAN } from './skenario';

const dasar = (nama: string, o: Partial<InputKelayakan> = {}): InputKelayakan => ({
  nama, horizonBulan: 60, diskontoTahunanPct: 12, pajakPersen: 0, nilaiResidu: 0,
  modal: [], pendapatan: [], biaya: [], skenario: structuredClone(SKENARIO_BAWAAN), ...o
});
const biaya = (nama: string) => ({ nama, nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, persenPendapatan: 0 });

/** Semua nominal 0: angka diisi pemilik. Diskonto 12% adalah angka awal, ganti sesuai biaya modal Anda. */
export const TEMPLATE: Record<'kosong' | 'reposisi_kost', InputKelayakan> = {
  kosong: dasar('Studi kelayakan baru'),
  reposisi_kost: dasar('Reposisi kost premium', {
    modal: ['Renovasi kamar', 'Perabot dan fasilitas', 'Perizinan dan lain-lain'].map((nama) => ({ nama, nominal: 0, bulan: 0 })),
    pendapatan: [{ nama: 'Sewa kamar premium', nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, rampUpBulan: 6 }],
    biaya: ['Listrik dan air', 'Kebersihan dan perawatan', 'Gaji dan operasional', 'Pemasaran'].map(biaya)
  })
};
