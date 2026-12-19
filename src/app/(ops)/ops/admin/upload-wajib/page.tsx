import { Paperclip } from 'lucide-react';
import { getSessionUser } from '@/lib/core/auth';
import { hanyaOwner } from '@/lib/core/roles';
import UploadWajibPanel from '@/components/UploadWajibPanel';

export const metadata = { title: 'Upload Wajib' };

export default async function UploadWajibPage() {
  const user = await getSessionUser();
  if (!user || !hanyaOwner(user.role)) {
    return (
      <div className="card">
        <p className="muted">Tidak punya akses ke halaman ini.</p>
      </div>
    );
  }
  return (
    <>
      <header className="page-head">
        <span className="icon-tile lg" aria-hidden><Paperclip size={24} /></span>
        <div>
          <h1 style={{ fontSize: '1.375rem' }}>Upload Wajib</h1>
          <p className="page-head-sub">Nyalakan atau matikan kewajiban unggah berkas/foto per form</p>
        </div>
      </header>
      <UploadWajibPanel />
    </>
  );
}
