import Link from 'next/link';
import { ChevronRight, CircleAlert } from 'lucide-react';

export interface ButirRingkas {
  label: string;
  jumlah: number;
  nada: 'merah' | 'kuning' | 'biru';
}

/** Kartu ringkas di beranda: jumlah per kategori dan satu tautan ke rincian. `gagal` ditampilkan sebagai gagal, bukan nol. */
export default function KartuRingkas({ judul, href, butir, gagal }: { judul: string; href: string; butir: ButirRingkas[]; gagal?: boolean }) {
  if (gagal) {
    return (
      <div className="banner error" role="alert">
        <CircleAlert size={16} />
        <span>{judul} gagal dimuat. Muat ulang halaman; jangan anggap tidak ada masalah.</span>
      </div>
    );
  }
  const ada = butir.filter((b) => b.jumlah > 0);
  return (
    <Link href={href} className="card kartu-ringkas" aria-label={`${judul}: buka rincian`}>
      <span className="kartu-ringkas__judul">{judul}</span>
      {ada.length ? (
        <span className="kartu-ringkas__butir">
          {ada.map((b) => (
            <span key={b.label} className={`kartu-ringkas__chip ${b.nada}`}>
              <b>{b.jumlah}</b> {b.label}
            </span>
          ))}
        </span>
      ) : (
        <span className="muted">Tidak ada</span>
      )}
      <ChevronRight size={18} aria-hidden />
    </Link>
  );
}
