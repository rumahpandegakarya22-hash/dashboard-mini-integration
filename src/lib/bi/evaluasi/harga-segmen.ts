const valid = (budget: number[]) => budget.filter((b) => Number.isFinite(b) && b > 0);

/** Kurva "estimasi niat": persen calon penyewa yang budget-nya ≥ harga. Bukan perilaku membeli. */
export function kurvaKemauanMembayar(budget: number[], hargaGrid: number[]): { harga: number; persen: number }[] {
  const b = valid(budget);
  if (!b.length) return [];
  return hargaGrid.map((harga) => ({ harga, persen: (b.filter((x) => x >= harga).length / b.length) * 100 }));
}

function median(x: number[]): number {
  const s = [...x].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function posisiHarga(harga: number, budget: number[], minSampel = 20) {
  const b = valid(budget);
  if (b.length < minSampel) return { n: b.length, cukup: false, persenMampu: null, medianBudget: null, selisihMedianPct: null };
  const med = median(b);
  return { n: b.length, cukup: true, persenMampu: (b.filter((x) => x >= harga).length / b.length) * 100, medianBudget: med, selisihMedianPct: ((harga - med) / med) * 100 };
}

export function bandingSegmen(rows: { segmen: string | null; pendapatanSewa: number; hariTerisi: number }[]) {
  const total = rows.reduce((a, r) => a + r.hariTerisi, 0);
  return rows.map((r) => ({
    segmen: r.segmen ?? 'Tidak diketahui',
    tarifPerHari: r.hariTerisi > 0 ? r.pendapatanSewa / r.hariTerisi : null,
    hariTerisi: r.hariTerisi,
    porsiPct: total > 0 ? (r.hariTerisi / total) * 100 : 0
  }));
}
