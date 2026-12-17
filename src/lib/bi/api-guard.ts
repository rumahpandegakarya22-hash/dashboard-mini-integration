import { requireDashboardAuth, requireOwner, type GuardResult } from '@/lib/dashboard/api-guard';

/** Gerbang API BI: login + 2FA + rate limit + Owner saja. */
export async function requireBi(): Promise<GuardResult> {
  const g = await requireDashboardAuth('bi');
  if (!g.ok) return g;
  const tolak = requireOwner(g.user);
  return tolak ? { ok: false, res: tolak } : g;
}
