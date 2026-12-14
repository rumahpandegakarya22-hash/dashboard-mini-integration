import { Wallet } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import { isAdmin, isFinance } from '@/lib/core/roles';
import { bukuBaru } from '@/lib/laporan/sumber';
import KeuanganPanel from '@/components/keuangan/KeuanganPanel';

export const metadata = { title: 'Keuangan' };

export default async function KeuanganPage() {
  const user = await getSessionUser();
  const tagihan = bukuBaru();
  if (!user || !(isFinance(user.role) || (tagihan && isAdmin(user.role)))) {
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
          <p className="page-head-sub">{isFinance(user.role) ? 'Catat uang keluar, masuk, dan pindah kas' : 'Tagihan dan pembayaran penghuni'}</p>
        </div>
      </header>
      <KeuanganPanel owner={user.role === 'owner'} buku={isFinance(user.role)} tagihan={tagihan} />
    </>
  );
}
