'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ReactNode } from 'react';

const tumpukan = { display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 } as const;

/** Bagian yang bisa dilipat/dibuka. Satu tombol per bagian; isi dirender hanya saat terbuka. */
export default function Bagian({ judul, buka, ganti, children, rapat }: { judul: string; buka: boolean; ganti: () => void; children: ReactNode; rapat?: boolean }) {
  return (
    <div style={{ marginTop: rapat ? 0 : 14 }}>
      <button type="button" className="btn-plain" aria-expanded={buka} onClick={ganti}>
        {buka ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />} {judul}
      </button>
      {buka && <div style={tumpukan}>{children}</div>}
    </div>
  );
}
