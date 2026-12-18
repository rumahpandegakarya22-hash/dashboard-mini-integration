import { hitungSensitivitas, hitungSkenario, type MetrikSkenario, type SensitivitasBaris } from './skenario';
import { jalankanMonteCarlo, type HasilMC, type SpekVariabel } from './monte-carlo';
import type { InputKelayakan, NamaSkenario } from './tipe';

export interface HasilKelayakan { skenario: Record<NamaSkenario, MetrikSkenario>; sensitivitas: SensitivitasBaris[]; monteCarlo: HasilMC | null }

/** Dipakai server (sumber kebenaran) dan klien (pratinjau). */
export function hitungSemua(input: InputKelayakan, spekMc: SpekVariabel[], o: { iterasi: number; seed: number }): HasilKelayakan {
  return {
    skenario: { optimistis: hitungSkenario(input, 'optimistis'), dasar: hitungSkenario(input, 'dasar'), pesimistis: hitungSkenario(input, 'pesimistis') },
    sensitivitas: hitungSensitivitas(input),
    monteCarlo: spekMc.length ? jalankanMonteCarlo(input, spekMc, o) : null
  };
}
