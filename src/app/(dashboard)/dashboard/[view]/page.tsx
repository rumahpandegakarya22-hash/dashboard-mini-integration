import { notFound, redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { DEFAULT_PERIOD, canOpenView, findPage } from '@/config/dashboard-nav';
import { loadDashboardData } from '@/lib/dashboard/views/load';
import DashboardShell from '@/components/dashboard/DashboardShell';
import { bolehBukaLandingAdmin } from '@/lib/landing-admin';
import OverviewFor, { type OverviewKey } from '@/components/dashboard/overviews/OverviewFor';
import ViewFor from '@/components/dashboard/pages/ViewFor';
import KalkulatorBisnis from '@/components/kalkulator/KalkulatorBisnis';
import { hanyaOwner } from '@/lib/kalkulator/skema';
import AnalitikPage, { PILIHAN_RENTANG } from '@/components/dashboard/pages/AnalitikPage';
import { ambilAnalitik } from '@/lib/analitik/ambil';
import PanelPengecualian from '@/components/dashboard/PanelPengecualian';
import KartuRisikoPerawatan from '@/components/dashboard/KartuRisikoPerawatan';
import { kodeBulanJakarta } from '@/lib/laporan-bulanan/periode';

export const dynamic = 'force-dynamic';

export default async function DashboardViewPage({
  params,
  searchParams
}: {
  params: Promise<{ view: string }>;
  searchParams: Promise<{ period?: string; from?: string; to?: string; rentang?: string }>;
}) {
  const s = await getAuthState();
  if (!s.dashboardUser) redirect('/pending');

  const { view } = await params;
  const sp = await searchParams;
  const user = s.dashboardUser;

  if (!canOpenView(user.role, view, user.kepala)) notFound();
  const page = findPage(user.role, view, user.kepala)!;
  const period = sp.period || DEFAULT_PERIOD;

  // Analitik: khusus owner, memuat datanya sendiri dengan rentang bulan sendiri.
  if (view === 'analitik') {
    if (!hanyaOwner(user.role)) notFound();
    const jumlahBulan = PILIHAN_RENTANG.find((r) => String(r) === sp.rentang) ?? 12;
    const analitik = await ambilAnalitik(kodeBulanJakarta(new Date()), jumlahBulan);
    return (
      <DashboardShell
        role={user.role}
        kepala={user.kepala}
        userName={user.name || user.username}
        tfaEnabled={s.totpEnrolled}
        hasOpsAccess={!!s.user}
        canLandingAdmin={bolehBukaLandingAdmin({ dashboard: user.role })}
        view={view}
        crumb={page.crumb}
        isDash
        period={period}
        from={sp.from}
        to={sp.to}
      >
        <AnalitikPage {...analitik} jumlahBulan={jumlahBulan} />
      </DashboardShell>
    );
  }

  // Kalkulator Bisnis: lapis kedua cek owner, dan tidak butuh data dashboard (tidak memanggil loadDashboardData).
  if (view === 'kalkulator') {
    if (!hanyaOwner(user.role)) notFound();
    return (
      <DashboardShell
        role={user.role}
        kepala={user.kepala}
        userName={user.name || user.username}
        tfaEnabled={s.totpEnrolled}
        hasOpsAccess={!!s.user}
        canLandingAdmin={bolehBukaLandingAdmin({ dashboard: user.role })}
        view={view}
        crumb={page.crumb}
        isDash
        period={period}
        from={sp.from}
        to={sp.to}
      >
        <KalkulatorBisnis />
      </DashboardShell>
    );
  }

  const loaded = await loadDashboardData(user.role, period, sp.from, sp.to, {
    withInventory: view === 'stok',
    withBebanDimuka: view === 'beban-dimuka'
  });
  const isDash = page.group === 'dash';

  return (
    <DashboardShell
      role={user.role}
      kepala={user.kepala}
      userName={user.name || user.username}
      tfaEnabled={s.totpEnrolled}
      hasOpsAccess={!!s.user}
      canLandingAdmin={bolehBukaLandingAdmin({ dashboard: user.role })}
      view={view}
      crumb={page.crumb}
      isDash={isDash}
      period={period}
      from={sp.from}
      to={sp.to}
    >
      {loaded.tabelGagal.length > 0 && (
        <div role="alert" style={{ margin: '0 0 12px', padding: '10px 14px', border: '1px solid #c0392b', background: '#fdecea', color: '#7b1d12', borderRadius: 8, fontSize: 14 }}>
          Data tidak lengkap: tabel {loaded.tabelGagal.join(', ')} gagal dibaca. Angka di halaman ini bisa lebih kecil dari kenyataan. Coba muat ulang; jika berlanjut, hubungi admin sistem.
        </div>
      )}
      {view === 'overview' && hanyaOwner(user.role) && <PanelPengecualian />}
      {view === 'overview' && hanyaOwner(user.role) && <KartuRisikoPerawatan />}
      {isDash && view !== 'stok' ? (
        <OverviewFor which={view as OverviewKey} loaded={loaded} period={period} from={sp.from} to={sp.to} />
      ) : (
        <ViewFor view={view} role={user.role} kepala={user.kepala} loaded={loaded} period={period} />
      )}
    </DashboardShell>
  );
}
