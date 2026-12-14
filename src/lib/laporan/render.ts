/* Satu tempat memilih pembuat HTML per jenis laporan keuangan (menu, unduhan, dan laporan bulanan). */
import { buildCalk } from './calk';
import { buildPerubahanEkuitas } from './ekuitas';
import { buildArusKas, buildLabaRugi, buildNeraca } from './generator';
import { bukuBaru } from './sumber';
import { htmlArusKas, htmlCalk, htmlLabaRugi, htmlNeraca, htmlPerubahanEkuitas } from './template';

export type JenisKeuangan = 'Cashflow' | 'LabaRugi' | 'Neraca' | 'Ekuitas' | 'CALK';

/** Ekuitas dan CALK hanya ada di buku baru; CALK memuat deposit per penghuni, jadi hanya Owner dan Finance. */
export const KHUSUS_KEUANGAN: ReadonlySet<string> = new Set(['Ekuitas', 'CALK']);
export const jenisKeuangan = (): JenisKeuangan[] =>
  bukuBaru() ? ['Cashflow', 'LabaRugi', 'Neraca', 'Ekuitas', 'CALK'] : ['Cashflow', 'LabaRugi', 'Neraca'];

export async function htmlLaporanKeuangan(jenis: JenisKeuangan, p: { kode: string; dari: string; sampai: string }, oleh: string): Promise<string> {
  if (jenis === 'LabaRugi') return htmlLabaRugi(await buildLabaRugi(p.dari, p.sampai), p.kode, oleh);
  if (jenis === 'Cashflow') return htmlArusKas(await buildArusKas(p.dari, p.sampai), p.kode, oleh);
  if (jenis === 'Ekuitas') return htmlPerubahanEkuitas(await buildPerubahanEkuitas(p.dari, p.sampai), p.kode, oleh);
  if (jenis === 'CALK') return htmlCalk(await buildCalk(p.sampai), p.kode, oleh);
  return htmlNeraca(await buildNeraca(p.sampai), p.kode, oleh);
}
