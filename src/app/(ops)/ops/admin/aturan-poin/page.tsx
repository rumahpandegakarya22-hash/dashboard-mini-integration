import Link from 'next/link';
import { ChevronLeft, Scale, ShieldAlert } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import AturanPoinPanel from '@/components/AturanPoinPanel';

export default async function AdminAturanPoinPage() {
  const user = await getSessionUser();
  if (!user) return null;

  if (user.role !== 'owner' && user.role !== 'admin_finance') {
    return (
      <div className="card success-card">
        <span className="icon-tile lg danger" aria-hidden>
          <ShieldAlert size={26} />
        </span>
        <h2>Tidak punya akses</h2>
        <p className="muted">Halaman ini hanya bisa diakses Owner dan Admin.</p>
        <Link className="btn-plain" href="/ops">
          <ChevronLeft size={18} />
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  return (
    <>
      <header className="page-head">
        <span className="icon-tile lg" aria-hidden>
          <Scale size={24} />
        </span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Aturan Poin</h1>
          <p className="page-head-sub">Bobot pelanggaran, tangga sanksi, dan batas waktu</p>
        </div>
      </header>
      <AturanPoinPanel bisaUbah={user.role === 'owner'} />
    </>
  );
}
