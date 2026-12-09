import type { ButirRingkas } from '@/components/KartuRingkas';
import type { KartuTagihan } from '@/components/PengingatTagihan';
import { JUDUL_TAHAP, URUTAN_TAHAP, type Tahap } from './tagihan';

const NADA: Record<Tahap, ButirRingkas['nada']> = { terlambat: 'merah', jatuh_tempo: 'kuning', pengingat: 'biru' };

export const ringkasTagihan = (daftar: Record<Tahap, KartuTagihan[]>): ButirRingkas[] =>
  URUTAN_TAHAP.map((t) => ({ label: JUDUL_TAHAP[t], jumlah: daftar[t].length, nada: NADA[t] }));
