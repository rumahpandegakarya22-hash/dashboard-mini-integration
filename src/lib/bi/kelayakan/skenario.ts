import { bangunArusKas } from './arus-kas';
import { diskontoBulanan, irrTahunan, npv, paybackBulan, roiPct } from './metrik';
import type { InputKelayakan, NamaSkenario, ParamSkenario } from './tipe';

/** Angka awal pilihan rencana; pemilik bisa mengubahnya di UI. */
export const SKENARIO_BAWAAN: Record<NamaSkenario, ParamSkenario> = {
  dasar: { pendapatanX: 1, biayaX: 1, modalX: 1, geserMulaiBulan: 0 },
  optimistis: { pendapatanX: 1.1, biayaX: 0.95, modalX: 0.95, geserMulaiBulan: 0 },
  pesimistis: { pendapatanX: 0.85, biayaX: 1.1, modalX: 1.15, geserMulaiBulan: 1 }
};

export interface MetrikSkenario { npv: number; irrTahunan: number | null; paybackBulan: number | null; roiPct: number | null; arus: number[]; kumulatif: number[] }
export interface SensitivitasBaris { variabel: 'pendapatan' | 'biaya' | 'modal' | 'diskonto'; npvRendah: number; npvTinggi: number }

export function metrikDari(arus: number[], diskontoPct: number): MetrikSkenario {
  let k = 0;
  return {
    npv: npv(arus, diskontoBulanan(diskontoPct)), irrTahunan: irrTahunan(arus), paybackBulan: paybackBulan(arus), roiPct: roiPct(arus),
    arus, kumulatif: arus.map((x) => (k += x))
  };
}

export const hitungSkenario = (input: InputKelayakan, nama: NamaSkenario): MetrikSkenario =>
  metrikDari(bangunArusKas(input, input.skenario[nama]), input.diskontoTahunanPct);

export function hitungSensitivitas(input: InputKelayakan, deltaPct = 20): SensitivitasBaris[] {
  const d = deltaPct / 100;
  const dasar = input.skenario.dasar;
  const nilai = (p: ParamSkenario, diskonto = input.diskontoTahunanPct) => metrikDari(bangunArusKas(input, p), diskonto).npv;
  const pasangan = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
  const faktor = (kunci: 'pendapatanX' | 'biayaX' | 'modalX') =>
    pasangan(nilai({ ...dasar, [kunci]: dasar[kunci] * (1 - d) }), nilai({ ...dasar, [kunci]: dasar[kunci] * (1 + d) }));
  const baris: [SensitivitasBaris['variabel'], [number, number]][] = [
    ['pendapatan', faktor('pendapatanX')],
    ['biaya', faktor('biayaX')],
    ['modal', faktor('modalX')],
    ['diskonto', pasangan(nilai(dasar, input.diskontoTahunanPct * (1 - d)), nilai(dasar, input.diskontoTahunanPct * (1 + d)))]
  ];
  return baris
    .map(([variabel, [npvRendah, npvTinggi]]) => ({ variabel, npvRendah, npvTinggi }))
    .sort((a, b) => Math.abs(b.npvTinggi - b.npvRendah) - Math.abs(a.npvTinggi - a.npvRendah));
}
