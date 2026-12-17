export interface ItemModal { nama: string; nominal: number; bulan: number }
export interface ItemPendapatan { nama: string; nilaiBulanan: number; pertumbuhanTahunanPct: number; mulaiBulan: number; rampUpBulan: number }
export interface ItemBiaya { nama: string; nilaiBulanan: number; pertumbuhanTahunanPct: number; mulaiBulan: number; persenPendapatan: number }
export interface ParamSkenario { pendapatanX: number; biayaX: number; modalX: number; geserMulaiBulan: number }
export type NamaSkenario = 'optimistis' | 'dasar' | 'pesimistis';
export interface InputKelayakan {
  nama: string; horizonBulan: number; diskontoTahunanPct: number; pajakPersen: number; nilaiResidu: number;
  modal: ItemModal[]; pendapatan: ItemPendapatan[]; biaya: ItemBiaya[];
  skenario: Record<NamaSkenario, ParamSkenario>;
}
