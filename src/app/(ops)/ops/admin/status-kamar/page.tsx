import { BedDouble } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import StatusKamarPanel from '@/components/StatusKamarPanel';
import PengingatTagihan from '@/components/PengingatTagihan';
import { bolehBukaStatusKamar, bolehLihatPengingat } from '@/lib/pengingat/tagihan';
import { muatKartuTagihan } from '@/lib/pengingat/beranda';

export const metadata = { title: 'Status Kamar' };

export default async function StatusKamarPage() {
  const user = await getSessionUser();
  if (!user || !bolehBukaStatusKamar(user.role)) {
    return (
      <div className="card">
        <p className="muted">Tidak punya akses ke halaman ini.</p>
      </div>
    );
  }
  // Data tagihan (termasuk nomor HP) hanya dibaca untuk role yang berhak; Sales tidak melihat panel status kamar.
  const bolehTagihan = bolehLihatPengingat(user.role);
  const bolehStatus = user.role !== 'sales';
  const tagihan = bolehTagihan ? await muatKartuTagihan() : null;
  return (
    <>
      <header className="page-head">
        <span className="icon-tile lg" aria-hidden>
          <BedDouble size={24} />
        </span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Status Kamar</h1>
          <p className="page-head-sub">{bolehStatus ? 'Tagihan jatuh tempo, tandai kamar Maintenance atau selesaikan Maintenance' : 'Tagihan jatuh tempo'}</p>
        </div>
      </header>
      {bolehTagihan && <PengingatTagihan daftar={tagihan} />}
      {bolehStatus && <StatusKamarPanel />}
    </>
  );
}
