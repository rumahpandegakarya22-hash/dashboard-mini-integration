import type { FieldDef } from './types';

export function terlihat(f: FieldDef, values: Record<string, string>): boolean {
  if (!f.showIf) return true;
  const val = values[f.showIf.field] ?? '';
  const target = f.showIf.equals;
  return Array.isArray(target) ? target.includes(val) : val === target;
}

/** Kosongkan field showIf yang jadi tersembunyi setelah `diubah` berganti nilai. */
export function resetTersembunyi(fields: FieldDef[], values: Record<string, string>, diubah: string): Record<string, string> {
  const next = { ...values };
  // Satu lintasan cukup selama field acuan didefinisikan di atas turunannya.
  const berubah = new Set([diubah]);
  for (const f of fields) {
    if (f.showIf && berubah.has(f.showIf.field) && !terlihat(f, next)) {
      next[f.name] = '';
      berubah.add(f.name);
    }
  }
  return next;
}
