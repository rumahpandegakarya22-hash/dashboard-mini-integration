export const DURASI_TARIF: { bulan: number; kolom: string }[] = [
  { bulan: 1, kolom: 'harga_bulan' },
  { bulan: 2, kolom: 'harga_2bulan' },
  { bulan: 3, kolom: 'harga_3bulan' },
  { bulan: 6, kolom: 'harga_6bulan' },
  { bulan: 9, kolom: 'harga_9bulan' },
  { bulan: 12, kolom: 'harga_tahun' }
];

// Huruf besar/kecil tidak diubah; pencocokan tanpa beda kapital dijaga database (COLLATE NOCASE).
export function normalisasiNamaTipe(nama: string): string {
  return nama.trim().replace(/\s+/g, ' ');
}

export function validasiTarif(
  input: Record<string, unknown>
): { ok: true; nilai: Record<string, number> } | { ok: false; error: string } {
  const nilai: Record<string, number> = {};
  for (const { bulan, kolom } of DURASI_TARIF) {
    const n = Math.round(Number(input[kolom]));
    if (!Number.isFinite(n) || n < 0) return { ok: false, error: `Tarif ${bulan} bulan tidak valid.` };
    if (n > 1_000_000_000) return { ok: false, error: `Tarif ${bulan} bulan tidak masuk akal (terlalu besar).` };
    nilai[kolom] = n;
  }
  if (nilai.harga_bulan <= 0) {
    return { ok: false, error: 'Tarif 1 bulan harus lebih dari 0 (dipakai menghitung DP).' };
  }
  return { ok: true, nilai };
}

/** harga[tipe][durasiBulan] = Rp per bulan. Baris dengan tipe kosong dan total <= 0 dilewati. */
export function petakanHargaTipe(
  rows: { tipe: string; harga: Record<string, number> }[]
): Record<string, Record<number, number>> {
  const hasil: Record<string, Record<number, number>> = {};
  for (const { tipe, harga } of rows) {
    if (!tipe) continue;
    hasil[tipe] = {};
    for (const { bulan, kolom } of DURASI_TARIF) {
      const total = Number(harga[kolom] ?? 0);
      if (total > 0) hasil[tipe][bulan] = Math.round(total / bulan);
    }
  }
  return hasil;
}
