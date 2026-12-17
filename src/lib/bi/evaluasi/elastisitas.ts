/** Ambang gerbang kecukupan: pilihan spec, ubah hanya di sini dan hanya dengan persetujuan owner. */
export const ATURAN_BAWAAN = { minPerubahan: 3, jarakMinHari: 30, minProspekPerRentang: 20 };

export interface RentangHarga { tipe: string; dari: string; sampai: string | null; harga: number; prospek: number; booking: number }

/** Elastisitas busur (titik tengah). null bila tak terdefinisi, tidak pernah NaN/Infinity. */
export function elastisitasBusur(p1: number, q1: number, p2: number, q2: number): number | null {
  if (p1 === p2 || q1 + q2 === 0 || p1 + p2 === 0) return null;
  const e = ((q2 - q1) / ((q1 + q2) / 2)) / ((p2 - p1) / ((p1 + p2) / 2));
  return Number.isFinite(e) ? e : null;
}

const hari = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000;
const perTipe = (rentang: RentangHarga[]) => {
  const m = new Map<string, RentangHarga[]>();
  for (const x of [...rentang].sort((a, b) => a.dari.localeCompare(b.dari))) m.set(x.tipe, [...(m.get(x.tipe) ?? []), x]);
  return m;
};
const label = (x: RentangHarga) => `${x.tipe} sejak ${x.dari}`;

export function periksaKecukupan(rentang: RentangHarga[], peristiwa: { tanggal: string }[], aturan = ATURAN_BAWAAN) {
  const kurangProspek: string[] = [], terganggu: string[] = [];
  let terbaik = 0;
  const tipeLolos: string[] = [];
  for (const daftar of perTipe(rentang).values()) {
    const ganggu = daftar.map((x) => peristiwa.some((p) => p.tanggal >= x.dari && (x.sampai === null || p.tanggal <= x.sampai)));
    const kurang = daftar.map((x) => x.prospek < aturan.minProspekPerRentang);
    daftar.forEach((x, i) => { if (ganggu[i]) terganggu.push(label(x)); else if (kurang[i]) kurangProspek.push(label(x)); });
    let n = 0;
    for (let i = 0; i + 1 < daftar.length; i++) {
      const baik = !ganggu[i] && !ganggu[i + 1] && !kurang[i] && !kurang[i + 1] && daftar[i].harga !== daftar[i + 1].harga;
      if (baik && hari(daftar[i].dari, daftar[i + 1].dari) >= aturan.jarakMinHari) n++;
    }
    terbaik = Math.max(terbaik, n);
    if (n >= aturan.minPerubahan) tipeLolos.push(daftar[0].tipe);
  }
  return { cukup: terbaik >= aturan.minPerubahan, tipeLolos, perubahanTerkumpul: terbaik, perubahanDibutuhkan: aturan.minPerubahan, kurangProspek, terganggu };
}

const mediannya = (x: number[]): number | null => {
  if (!x.length) return null;
  const s = [...x].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function elastisitasPerTipe(rentang: RentangHarga[], jarakMinHari = ATURAN_BAWAAN.jarakMinHari) {
  return [...perTipe(rentang)].map(([tipe, daftar]) => {
    const pasangan = daftar.slice(1).map((ke, i) => {
      const dari = daftar[i];
      const e = dari.prospek > 0 && ke.prospek > 0 && hari(dari.dari, ke.dari) >= jarakMinHari ? elastisitasBusur(dari.harga, dari.booking / dari.prospek, ke.harga, ke.booking / ke.prospek) : null;
      return { dari, ke, e };
    });
    return { tipe, pasangan, median: mediannya(pasangan.flatMap((p) => (p.e === null ? [] : [p.e]))) };
  });
}

export function tafsirElastisitas(e: number | null): 'elastis' | 'inelastis' | 'unitary' | 'tidak terdefinisi' {
  if (e === null || !Number.isFinite(e)) return 'tidak terdefinisi';
  const a = Math.abs(e);
  return Math.abs(a - 1) < 1e-9 ? 'unitary' : a > 1 ? 'elastis' : 'inelastis';
}
