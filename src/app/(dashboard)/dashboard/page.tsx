import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { DEFAULT_PERIOD, findPage } from '@/config/dashboard-nav';
import { loadDashboardData } from '@/lib/dashboard/views/load';
import DashboardShell from '@/components/dashboard/DashboardShell';
import { bolehBukaLandingAdmin } from '@/lib/landing-admin';
import OverviewFor from '@/components/dashboard/overviews/OverviewFor';
import PanelPengecualian from '@/components/dashboard/PanelPengecualian';
import KartuRisikoPerawatan from '@/components/dashboard/KartuRisikoPerawatan';
import { hanyaOwner } from '@/lib/core/roles';
import { guardDashboard } from '@/lib/core/routing';

export const dynamic = 'force-dynamic';

/** Overview per role — halaman default `/dashboard`. */
export default async function DashboardPage({
  searchParams
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  const s = await getAuthState();
  const gate = guardDashboard(s);
  if (gate !== true) redirect(gate);

  const sp = await searchParams;
  const user = s.dashboardUser!;
  const period = sp.period || DEFAULT_PERIOD;
  const page = findPage(user.role, 'overview')!;

  const loaded = await loadDashboardData(user.role, period, sp.from, sp.to);

  return (
    <DashboardShell
      role={user.role}
      kepala={user.kepala}
      userName={user.name || user.username}
      tfaEnabled={s.totpEnrolled}
      hasOpsAccess={!!s.user}
      canLandingAdmin={bolehBukaLandingAdmin({ dashboard: user.role })}
      view="overview"
      crumb={page.crumb}
      isDash
      period={period}
      from={sp.from}
      to={sp.to}
    >
      {hanyaOwner(user.role) && <PanelPengecualian />}
      {hanyaOwner(user.role) && <KartuRisikoPerawatan />}
      <OverviewFor which={user.role} loaded={loaded} period={period} from={sp.from} to={sp.to} />
    </DashboardShell>
  );
}
