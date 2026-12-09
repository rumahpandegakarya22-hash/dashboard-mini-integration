import Link from 'next/link';
import { ChevronLeft, Gauge, ShieldAlert } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import { bolehLihatKri } from '@/lib/kri/akses';
import { muatKri } from '@/lib/kri/muat';
import RisikoPerawatanDaftar from '@/components/RisikoPerawatanDaftar';

export const metadata = { title: 'Risiko Perawatan' };

export default async function RisikoPerawatanPage() {
  const user = await getSessionUser();
  if (!user) return null;

  if (!bolehLihatKri(user.role)) {
    return (
      <div className="card success-card">
        <span className="icon-tile lg danger" aria-hidden>
          <ShieldAlert size={26} />
        </span>
        <h2>Tidak punya akses</h2>
        <p className="muted">Halaman ini hanya bisa diakses Owner dan Operasional.</p>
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
          <h1 style={{ fontSize: '1.375rem' }}>Risiko Perawatan</h1>
          <p className="page-head-sub">Perawatan rutin yang lewat atau akan jatuh tempo</p>
        </div>
      </header>
      <RisikoPerawatanDaftar hasil={await muatKri()} />
    </>
  );
}
