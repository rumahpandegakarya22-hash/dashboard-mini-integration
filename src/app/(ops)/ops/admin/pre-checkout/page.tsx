import { redirect } from 'next/navigation';
import { DoorClosed } from 'lucide-react';
import { getAuthState } from '@/lib/core/auth';
import { guardOps } from '@/lib/core/routing';
import KondisiKamarPanel from '@/components/KondisiKamarPanel';
import { ambilUploadNonaktif, PRE_CHECKOUT } from '@/lib/upload-wajib';

export default async function PreCheckOutPage() {
  const s = await getAuthState();
  const gate = guardOps(s);
  if (gate !== true) redirect(gate);

  const role = s.user!.role;
  if (!['owner', 'operasional'].includes(role)) {
    return <div className="card"><p className="muted">Tidak punya akses.</p></div>;
  }

  const fotoWajib = !(await ambilUploadNonaktif()).has(PRE_CHECKOUT);

  return (
    <>
      <header className="page-head">
        <span className="icon-tile lg" aria-hidden><DoorClosed size={24} /></span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Pre-Check Out</h1>
          <p className="page-head-sub">Form kondisi kamar sebelum penghuni keluar</p>
        </div>
      </header>
      <KondisiKamarPanel fase="akhir" fotoWajib={fotoWajib} />
    </>
  );
}
