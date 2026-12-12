// Satu-satunya tempat yang memutuskan apakah bypass login lokal boleh aktif (dipakai auth.ts dan proxy.ts).
// Hanya `next dev` di komputer pengembang: NODE_ENV=development, DEV_BYPASS_AUTH=1 disetel manual, dan bukan di
// Vercel (semua lingkungannya) maupun CI. Di build production/preview NODE_ENV selalu "production", jadi bypass
// mati walau variabelnya tidak sengaja ikut ter-deploy.
export function bypassDevAktif(env: Record<string, string | undefined> = process.env): boolean {
  return (
    env.NODE_ENV === 'development' &&
    env.DEV_BYPASS_AUTH === '1' &&
    !env.VERCEL &&
    !env.VERCEL_ENV &&
    !env.CI
  );
}

const PERAN = ['owner', 'pengawas', 'admin', 'finance', 'operasional', 'sales', 'marketing'];

/** Peran akun palsu saat bypass aktif: cookie dev_role (uji E2E per peran), lalu DEV_BYPASS_ROLE, lalu owner. */
export function peranBypass(cookie?: string, env: Record<string, string | undefined> = process.env): string {
  return [cookie, env.DEV_BYPASS_ROLE].find((r) => r && PERAN.includes(r)) ?? 'owner';
}
