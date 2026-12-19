import { turso } from './core/turso';
import { setConfig } from './app-config';
import { MODULES } from './modules/registry';
import type { FieldDef } from './modules/types';
import { tanpaUploadWajib } from './modules/show-if';

/** Kunci app_config: daftar id modul/form yang upload wajibnya DIMATIKAN (dipisah koma). Kosong = semua wajib. */
export const KUNCI_UPLOAD_NONAKTIF = 'upload_wajib_nonaktif';

export const PRE_CHECKIN = 'pre-checkin';
export const PRE_CHECKOUT = 'pre-checkout';

export interface ItemUploadWajib {
  id: string;
  label: string;
}

/** Semua form yang punya upload wajib: modul registry dengan field file wajib + dua form kondisi kamar. */
export function daftarUploadWajib(): ItemUploadWajib[] {
  const modul = MODULES.filter((m) => m.ready && m.fields?.some((f) => f.type === 'file' && f.required)).map((m) => ({
    id: m.id,
    label: m.title
  }));
  return [
    ...modul,
    { id: PRE_CHECKIN, label: 'Pre-Check In Form (foto kamar + foto tiap item)' },
    { id: PRE_CHECKOUT, label: 'Pre-Check Out Form (foto tiap item)' }
  ];
}

/** Baca langsung dari DB (bukan cache): di serverless tiap instance punya cache sendiri. */
export async function ambilUploadNonaktif(): Promise<Set<string>> {
  const res = await turso().execute({ sql: 'SELECT value FROM app_config WHERE key = ?', args: [KUNCI_UPLOAD_NONAKTIF] });
  const sah = new Set(daftarUploadWajib().map((i) => i.id));
  return new Set(
    String(res.rows[0]?.[0] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => sah.has(s))
  );
}

export async function aturUploadWajib(id: string, wajib: boolean, oleh?: string): Promise<void> {
  const nonaktif = await ambilUploadNonaktif();
  if (wajib) nonaktif.delete(id);
  else nonaktif.add(id);
  await setConfig(KUNCI_UPLOAD_NONAKTIF, [...nonaktif].join(','), oleh);
}

/** Field efektif sebuah modul: upload tidak wajib bila owner mematikannya. */
export async function fieldEfektif(moduleId: string, fields: FieldDef[]): Promise<FieldDef[]> {
  if (!fields.some((f) => f.type === 'file')) return fields;
  return (await ambilUploadNonaktif()).has(moduleId) ? tanpaUploadWajib(fields) : fields;
}
