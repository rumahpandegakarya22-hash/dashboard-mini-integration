import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { guardOps } from '@/lib/core/routing';
import { canAccess, isAdmin, isFinance, canUseInventory, canUsePreForm, ROLE_LABEL } from '@/lib/core/roles';
import { bukuBaru } from '@/lib/laporan/sumber';
import { MODULES } from '@/lib/modules/registry';
import { modulLama } from '@/lib/modules/modul-lama';
import AppShell from '@/components/AppShell';
import { bolehBukaStatusKamar, bolehLihatPengingat } from '@/lib/pengingat/tagihan';
import { bolehLihatKri } from '@/lib/kri/akses';
import { bolehBukaLandingAdmin } from '@/lib/landing-admin';

/**
 * Layout route group Ops. Urutan gerbang: login Clerk (proxy.ts) →
 * step-up 2FA (/2fa) → approval Owner (/pending) → app.
 *
 * `data-app="ops"` mengikat seluruh token visual theme-ops.css ke subtree ini
 * (§4): dashboard memakai wrapper sendiri, sehingga kedua tema tidak pernah
 * bocor silang meski memakai nama token yang sama.
 */
export default async function OpsLayout({ children }: { children: React.ReactNode }) {
  const s = await getAuthState();
  const gate = guardOps(s);
  if (gate !== true) redirect(gate);

  const user = s.user!;
  const visible = MODULES.filter((m) => canAccess(user.role, m.id) && !modulLama(m.id)).map((m) => ({ id: m.id, title: m.title }));

  return (
    <div data-app="ops">
      <AppShell userName={user.name} roleLabel={ROLE_LABEL[user.role]} isOwner={user.role === 'owner'}
        canKelola={isAdmin(user.role)}
        canFinance={isFinance(user.role)}
        canPenerimaan={bukuBaru() && isAdmin(user.role)}
        canLandingPage={bolehBukaLandingAdmin({ ops: user.role })}
        canRiwayatBayar={user.role === 'owner' || user.role === 'admin' || user.role === 'finance' || user.role === 'sales'}
        tanpaRiwayat={bukuBaru()}
        canInspeksi={user.role === 'owner' || user.role === 'admin' || user.role === 'operasional'}
        canKamar={bolehBukaStatusKamar(user.role)}
        canTagihan={bolehLihatPengingat(user.role)}
        canRisiko={bolehLihatKri(user.role)}
        canPreForm={canUsePreForm(user.role)}
        canInventory={canUseInventory(user.role)}
        hasDashboardAccess={!!s.dashboardUser} modules={visible}>
        {children}
      </AppShell>
    </div>
  );
}
