'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import type { Lokasi } from '@/lib/bi/lokasi';

export default function FilterLokasi({ daftar, aktif }: { daftar: Lokasi[]; aktif: string }) {
  const router = useRouter();
  const path = usePathname();
  const q = useSearchParams();

  function pilih(id: string) {
    const p = new URLSearchParams(q.toString());
    if (id) p.set('lokasi', id);
    else p.delete('lokasi');
    router.push(`${path}${p.size ? `?${p}` : ''}`);
  }

  const opsi = [...daftar.map((l) => ({ id: l.locationId, label: `${l.nama}${l.status === 'rencana' ? ' (rencana)' : ''}` })), { id: '', label: 'Gabungan' }];
  return (
    <div className="seg" role="group" aria-label="Pilih lokasi">
      {opsi.map((o) => (
        <button key={o.id || 'semua'} type="button" className={`seg__btn${aktif === o.id ? ' is-active' : ''}`} onClick={() => pilih(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
