/** Dicicil: uang masuk dua kali atau lebih, atau sudah masuk tetapi belum lunas. */
export function dicicil(sisa: number, riwayat: { jenis: string }[] = []): boolean {
  const n = riwayat.filter((r) => r.jenis === 'terima_tagihan').length;
  return n >= 2 || (n === 1 && sisa > 0);
}

/** n bulan sesudah `iso`; tanggal yang tidak ada di bulan tujuan jatuh ke hari terakhirnya. */
function bulanSesudah(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const akhir = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, akhir))).toISOString().slice(0, 10);
}

/** Usulan rencana cicilan untuk form: sisanya dibagi rata per bulan, isian tangan dipertahankan. */
export function susunJadwal(total: number, n: number, tanggal: string, isian: { nominal?: number; jatuhTempo?: string }[]): { nominal: number; jatuhTempo: string }[] {
  let terpakai = 0;
  return Array.from({ length: n }, (_, i) => {
    const nominal = isian[i]?.nominal ?? Math.max(Math.floor((total - terpakai) / (n - i)), 0);
    terpakai += nominal;
    return { nominal, jatuhTempo: i === 0 ? tanggal : isian[i]?.jatuhTempo || bulanSesudah(tanggal, i) };
  });
}
