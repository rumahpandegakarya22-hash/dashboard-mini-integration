import Link from 'next/link';
import { ChevronLeft, Gauge, ShieldAlert } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import AturanKriPanel from '@/components/AturanKriPanel';

export default async function AdminAturanKriPage() {
  const user = await getSessionUser();
  if (!user) return null;

  if (user.role !== 'owner') {
    return (
      <div className="card success-card">
        <span className="icon-tile lg danger" aria-hidden>
          <ShieldAlert size={26} />
        </span>
        <h2>Hanya untuk Owner</h2>
        <p className="muted">Halaman aturan KRI hanya bisa diakses akun Owner.</p>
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
          <Gauge size={24} />
        </span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Aturan KRI</h1>
          <p className="page-head-sub">Jadwal perawatan rutin yang dipantau</p>
        </div>
      </header>
      <AturanKriPanel />
    </>
  );
}
