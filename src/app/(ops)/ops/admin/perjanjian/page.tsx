import { redirect } from 'next/navigation';
import { FileSignature } from 'lucide-react';
import { getAuthState } from '@/lib/core/auth';
import { guardOps } from '@/lib/core/routing';
import PerjanjianPanel from '@/components/PerjanjianPanel';

export const metadata = { title: 'Perjanjian Kontrak Sewa' };

export default async function PerjanjianPage() {
  const s = await getAuthState();
  const gate = guardOps(s);
  if (gate !== true) redirect(gate);

  if (!['owner', 'admin'].includes(s.user!.role)) {
    return <div className="card"><p className="muted">Tidak punya akses.</p></div>;
  }

  return (
    <>
      <header className="page-head">
        <span className="icon-tile lg" aria-hidden><FileSignature size={24} /></span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Perjanjian Kontrak Sewa</h1>
          <p className="page-head-sub">Buat PDF perjanjian dari data booking</p>
        </div>
      </header>
      <PerjanjianPanel />
    </>
  );
}
