/* Bentuk tautan berkas. Aman dipakai di browser (tanpa dependensi server).
   Berkas R2 disimpan di database sebagai /api/ops/berkas/r2_<jenis>_<32 hex>. */

const ID_R2 = /^r2_([a-z-]{1,40})_[0-9a-f]{32}$/;

/** Jenis unggahan dari ID berkas R2; null bila bukan ID R2 (mis. fileId Drive). */
export const jenisDariId = (id: string): string | null => ID_R2.exec(id)?.[1] ?? null;

export const tautanR2 = (link: string): boolean =>
  link.startsWith('/api/ops/berkas/') && jenisDariId(link.slice('/api/ops/berkas/'.length)) !== null;

/** Alamat yang bisa dipakai sebagai gambar/unduhan. Link Drive biasa adalah halaman, jadi dialihkan ke penyaji berkas. */
export function urlBuka(link: string): string | null {
  if (tautanR2(link)) return link;
  const m = link.match(/\/d\/([A-Za-z0-9_-]{10,120})/) ?? link.match(/[?&]id=([A-Za-z0-9_-]{10,120})/);
  return m ? `/api/ops/berkas/${m[1]}` : null;
}

/** Tautan yang boleh disimpan dari browser: berkas R2 aplikasi ini atau Google Drive. */
export function tautanUnggahan(s: string): boolean {
  if (tautanR2(s)) return true;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && (u.hostname === 'drive.google.com' || u.hostname === 'docs.google.com');
  } catch {
    return false;
  }
}
