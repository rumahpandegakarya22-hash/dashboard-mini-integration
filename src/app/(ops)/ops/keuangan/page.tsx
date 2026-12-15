import { Wallet } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import { isAdmin, isFinance } from '@/lib/core/roles';
import { bukuBaru } from '@/lib/laporan/sumber';
import { MEREK } from '@/config/merek';
import { turso } from '@/lib/core/turso';
import { bacaWoId, muatDariWo } from '@/lib/akuntansi/dari-wo';
import KeuanganPanel from '@/components/keuangan/KeuanganPanel';

export const metadata = { title: 'Keuangan' };

export default async function KeuanganPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getSessionUser();
  const tagihan = bukuBaru();
  if (!tagihan) {
    return (
      <div className="card">
        <p className="muted">Menu Keuangan baru belum diaktifkan.</p>
      </div>
    );
  }
  if (!user || !(isFinance(user.role) || isAdmin(user.role))) {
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
      <KeuanganPanel owner={user.role === 'owner'} buku={isFinance(user.role)} tagihan={tagihan} bukti={tagihan && MEREK.temanRara} dariWo={isFinance(user.role) ? await muatDariWo(turso(), bacaWoId(await searchParams)) : null} />
    </>
  );
}
