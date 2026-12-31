/**
 * Pesan galat yang aman dikirim ke browser: hanya Error buatan sendiri (name masih "Error", tanpa code/status).
 * Galat library (database, Google, Clerk, TypeError) diganti pesan cadangan dan dicatat di log server.
 */
export function pesanAman(e: unknown, cadangan: string): string {
  if (e instanceof Error && e.name === 'Error' && !('code' in e) && !('status' in e) && !('config' in e)) return e.message;
  console.error('[galat]', e);
  return cadangan;
}
