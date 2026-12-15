import { Wallet } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import DepositSettingPanel from '@/components/DepositSettingPanel';
import DepositTransaksiPanel from '@/components/DepositTransaksiPanel';
import { bukuBaru } from '@/lib/laporan/sumber';

export const metadata = { title: 'Setting Deposit' };

export default async function DepositPage() {
  const user = await getSessionUser();
  if (!user || (user.role !== 'owner' && user.role !== 'finance')) {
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
          <h1 style={{ fontSize: '1.375rem' }}>Setting Deposit</h1>
          <p className="page-head-sub">Deposit jaminan penghuni dan pelunasan denda</p>
        </div>
      </header>
      <DepositSettingPanel />
      {!bukuBaru() && <DepositTransaksiPanel />}
    </>
  );
}
