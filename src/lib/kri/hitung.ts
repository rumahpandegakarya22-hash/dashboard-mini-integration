/* KRI perawatan: status dihitung saat dibaca, tidak disimpan. Murni, tanpa akses DB. */

export type StatusKri = 'lewat' | 'akan_datang' | 'aman';

export interface AturanKri {
  id: number;
  nama: string;
  fasilitas: string;
  jenisPerawatan: string | null;
  intervalHari: number;
  akanDatangHari: number;
  tanggalAwal: string;
  aktif: boolean;
}

export interface HasilKri {
  aturan: AturanKri;
  terakhir: string;
  jatuhTempo: string;
  /** Jatuh tempo dikurangi hari ini; negatif = sudah lewat. */
  sisaHari: number;
  status: StatusKri;
}

const HARI = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export function hitungKri(a: AturanKri, tanggalSelesai: string[], hariIni: string): HasilKri {
  const terakhir = [a.tanggalAwal, ...tanggalSelesai].map((t) => t.slice(0, 10)).reduce((x, y) => (y > x ? y : x));
  const jatuh = ms(terakhir) + a.intervalHari * HARI;
  const sisaHari = Math.round((jatuh - ms(hariIni)) / HARI);
  const status: StatusKri = sisaHari < 0 ? 'lewat' : sisaHari <= a.akanDatangHari ? 'akan_datang' : 'aman';
  return { aturan: a, terakhir, jatuhTempo: iso(jatuh), sisaHari, status };
}

const URUTAN: Record<StatusKri, number> = { lewat: 0, akan_datang: 1, aman: 2 };

export const urutkanKri = (h: HasilKri[]): HasilKri[] =>
  [...h].sort((a, b) => URUTAN[a.status] - URUTAN[b.status] || a.sisaHari - b.sisaHari || a.aturan.nama.localeCompare(b.aturan.nama));

export function ringkasKri(h: HasilKri[]): Record<StatusKri, number> {
  const r: Record<StatusKri, number> = { lewat: 0, akan_datang: 0, aman: 0 };
  for (const x of h) r[x.status]++;
  return r;
}

/** Putaran pengingat "lewat": naik setiap 7 hari terlambat. */
export const putaranLewat = (sisaHari: number): number => Math.floor(-sisaHari / 7);
