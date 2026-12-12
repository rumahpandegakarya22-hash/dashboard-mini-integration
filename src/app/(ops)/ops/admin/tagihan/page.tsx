import { ReceiptText } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import PengingatTagihan from '@/components/PengingatTagihan';
import { bolehLihatPengingat } from '@/lib/pengingat/tagihan';
import { muatKartuTagihan } from '@/lib/pengingat/beranda';

export const metadata = { title: 'Tagihan Sewa' };

export default async function TagihanPage() {
  const user = await getSessionUser();
  if (!user || !bolehLihatPengingat(user.role)) {
    return (
      <div className="card">
        <p className="muted">Tidak punya akses ke halaman ini.</p>
      </div>
    );
  }
  const tagihan = await muatKartuTagihan();
  return (
    <>
      <header className="page-head">
        <span className="icon-tile lg" aria-hidden>
          <ReceiptText size={24} />
        </span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Tagihan Sewa</h1>
          <p className="page-head-sub">Tagihan jatuh tempo dan pengingat ke penghuni</p>
        </div>
      </header>
      <PengingatTagihan daftar={tagihan} />
    </>
  );
}
