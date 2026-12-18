import type { AuthState } from '../core/auth';
import { guardDashboard, type Landing } from '../core/routing';
import { hanyaOwner } from '../core/roles';

/** Boleh masuk /bi? Hanya Owner. Selain true = tujuan pengalihan. */
export function guardBi(s: AuthState): true | Landing {
  const g = guardDashboard(s);
  if (g !== true) return g;
  return hanyaOwner(s.dashboardUser!.role) ? true : '/dashboard';
}
