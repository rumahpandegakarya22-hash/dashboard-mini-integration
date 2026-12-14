import { Wallet } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import { isFinance } from '@/lib/core/roles';
import KeuanganPanel from '@/components/keuangan/KeuanganPanel';

export const metadata = { title: 'Keuangan' };

export default async function KeuanganPage() {
  const user = await getSessionUser();
  if (!user || !isFinance(user.role)) {
    return (
      <div className="card">
        <p className="muted">Tidak punya akses ke halaman ini.</p>
      </div>
    );
  }
  return (
    <>
      <header className="page-head">
        <span className="icon-tile lg" aria-hidden><Wallet size={24} /></span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Keuangan</h1>
          <p className="page-head-sub">Catat uang keluar, masuk, dan pindah kas</p>
        </div>
      </header>
      <KeuanganPanel owner={user.role === 'owner'} />
    </>
  );
}
