import Link from 'next/link';
import { ChevronLeft, ShieldAlert, Wifi } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import WifiPanel from '@/components/WifiPanel';
import { MEREK } from '@/config/merek';
import { notFound } from 'next/navigation';

export default async function AdminWifiPage() {
  if (!MEREK.temanRara) notFound();
  const user = await getSessionUser();
  if (!user) return null; // (ops)/layout sudah redirect ke /login

  if (user.role !== 'owner' && user.role !== 'admin_finance') {
    return (
      <div className="card success-card">
        <span className="icon-tile lg danger" aria-hidden>
          <ShieldAlert size={26} />
        </span>
        <h2>Tidak punya akses</h2>
        <p className="muted">Kredensial WiFi hanya bisa dikelola Owner dan Staff Admin.</p>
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
          <Wifi size={24} />
        </span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Kredensial WiFi</h1>
          <p className="page-head-sub">Username &amp; password internet</p>
        </div>
      </header>
      <WifiPanel />
    </>
  );
}
