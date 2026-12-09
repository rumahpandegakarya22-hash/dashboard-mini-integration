import { turso } from '../core/turso';
import { hariIniIso } from '../format-tanggal';
import { bacaKri } from './db';
import type { HasilKri } from './hitung';

/** null = gagal dibaca; pemanggil harus menampilkannya sebagai gagal, bukan "aman". */
export async function muatKri(): Promise<HasilKri[] | null> {
  try {
    return await bacaKri(turso(), hariIniIso());
  } catch (e) {
    console.error('[kri] gagal membaca:', e);
    return null;
  }
}
