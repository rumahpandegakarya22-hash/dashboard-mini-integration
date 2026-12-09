import { MEREK } from '@/config/merek';
import mentah from './templates.json';

/** Template pesan dengan nama usaha terisi; {{Nama Kost}} di JSON diganti dari config/merek. */
export const templates = mentah.map((t) => ({ ...t, isi: t.isi.replaceAll('{{Nama Kost}}', MEREK.namaLengkap) }));
