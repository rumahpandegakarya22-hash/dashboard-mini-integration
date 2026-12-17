import type { InputKelayakan, ParamSkenario } from './tipe';

/** Indeks 0 = bulan 0. Pajak disederhanakan: persen × laba bulanan positif, tanpa penyusutan dan kompensasi rugi. */
export function bangunArusKas(input: InputKelayakan, p: ParamSkenario): number[] {
  const n = input.horizonBulan;
  const arus: number[] = [];
  for (let m = 0; m <= n; m++) {
    let pendapatan = 0;
    for (const it of input.pendapatan) {
      const mulai = Math.max(1, it.mulaiBulan + p.geserMulaiBulan);
      if (m < mulai) continue;
      const ramp = it.rampUpBulan > 0 ? Math.min(1, (m - mulai + 1) / it.rampUpBulan) : 1;
      pendapatan += it.nilaiBulanan * (1 + it.pertumbuhanTahunanPct / 100) ** Math.floor((m - mulai) / 12) * ramp;
    }
    pendapatan *= p.pendapatanX;
    let biaya = 0;
    for (const it of input.biaya) {
      if (m < Math.max(1, it.mulaiBulan)) continue;
      biaya += it.nilaiBulanan * (1 + it.pertumbuhanTahunanPct / 100) ** Math.floor((m - Math.max(1, it.mulaiBulan)) / 12) + (it.persenPendapatan / 100) * pendapatan;
    }
    biaya *= p.biayaX;
    const pajak = (input.pajakPersen / 100) * Math.max(0, pendapatan - biaya);
    const modal = input.modal.filter((x) => x.bulan === m).reduce((a, x) => a + x.nominal, 0) * p.modalX;
    arus.push(pendapatan - biaya - pajak - modal + (m === n ? input.nilaiResidu : 0));
  }
  return arus;
}
