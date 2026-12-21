import Link from 'next/link';
import { BedDouble, ChevronLeft, ShieldAlert } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import TipeKamarPanel from '@/components/TipeKamarPanel';

export default async function AdminTipeKamarPage() {
  const user = await getSessionUser();
  if (!user) return null; // (ops)/layout sudah redirect ke /login

  if (user.role !== 'owner') {
    return (
      <div className="card success-card">
        <span className="icon-tile lg danger" aria-hidden>
          <ShieldAlert size={26} />
        </span>
        <h2>Hanya untuk Owner</h2>
        <p className="muted">Halaman atur tipe kamar hanya bisa diakses akun Owner.</p>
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
          <BedDouble size={24} />
        </span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Atur Tipe Kamar</h1>
          <p className="page-head-sub">Tentukan tipe untuk tiap nomor kamar</p>
        </div>
      </header>
      <div className="form-col">
        <TipeKamarPanel />
      </div>
    </>
  );
}
