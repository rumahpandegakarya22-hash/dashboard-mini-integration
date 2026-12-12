/** Link Google Drive (/file/d/<id>/view, ?id=<id>) -> penyaji berkas Ops yang memeriksa sesi. Link Drive biasa tidak bisa dipakai sebagai gambar. */
export function urlBerkasDrive(link: string): string | null {
  const m = link.match(/\/d\/([A-Za-z0-9_-]{10,120})/) ?? link.match(/[?&]id=([A-Za-z0-9_-]{10,120})/);
  return m ? `/api/ops/berkas/${m[1]}` : null;
}
