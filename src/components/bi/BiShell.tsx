import { Suspense } from 'react';
import Link from 'next/link';
import type { Lokasi } from '@/lib/bi/lokasi';
import FilterLokasi from './FilterLokasi';

export default function BiShell({ daftar, aktif, children }: { daftar: Lokasi[]; aktif: string; children: React.ReactNode }) {
  return (
    <div className="main" style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Business Analytics</h1>
        <nav style={{ display: 'flex', gap: 12 }}>
          <Link href="/bi">Ringkasan</Link>
          <Link href="/bi/kalkulator">Kalkulator</Link>
          <Link href="/bi/kelayakan">Studi Kelayakan</Link>
          <Link href="/bi/evaluasi">Evaluasi</Link>
          <Link href="/dashboard">Kembali ke Dashboard</Link>
        </nav>
        <div style={{ marginLeft: 'auto' }}>
          <Suspense fallback={null}>
            <FilterLokasi daftar={daftar} aktif={aktif} />
          </Suspense>
        </div>
      </header>
      {children}
    </div>
  );
}
