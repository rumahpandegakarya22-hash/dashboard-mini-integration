import Link from 'next/link';
import GrafikAnalitik from '@/components/charts/GrafikAnalitik';
import Reveal from '@/components/ui/Reveal';
import type { SpekGrafik } from '@/lib/analitik/susun';

export const PILIHAN_RENTANG = [6, 12, 24] as const;

const BAGIAN: { judul: string; kelas: string; id: string[] }[] = [
  { judul: 'Hunian', kelas: 'grid', id: ['okupansi'] },
  { judul: 'Komplain & biaya perbaikan', kelas: 'grid row-2', id: ['pareto-komplain', 'pareto-perbaikan', 'pareto-perawatan'] },
  { judul: 'Beban', kelas: 'grid', id: ['beban'] },
  { judul: 'Lama tinggal & waktu respons', kelas: 'grid row-2', id: ['hist-lama-tinggal', 'hist-respons-perbaikan', 'hist-respons-pengaduan'] },
  { judul: 'Demografi penghuni', kelas: 'grid row-2', id: ['hist-usia', 'hist-usia-masuk'] },
  { judul: 'Produktivitas operasional', kelas: 'grid row-2', id: ['output', 'produktivitas'] }
];

export default function AnalitikPage({ grafik, rentang, jumlahBulan }: { grafik: SpekGrafik[]; rentang: string; jumlahBulan: number }) {
  return (
    <div className="view an">
      <div className="an-atas">
        <p>Data {rentang}. Filter periode di samping tidak berlaku di halaman ini.</p>
        <nav className="an-pilih" aria-label="Rentang data">
          {PILIHAN_RENTANG.map((r) => (
            <Link key={r} href={`/dashboard/analitik?rentang=${r}`} aria-current={r === jumlahBulan}>
              {r} bulan
            </Link>
          ))}
        </nav>
      </div>
      {BAGIAN.map((b, i) => (
        <Reveal tier={Math.min(i, 3) as 0 | 1 | 2 | 3} key={b.judul}>
          <h2 className="grp-head">{b.judul}</h2>
          <div className={b.kelas}>
            {b.id.map((id) => {
              const s = grafik.find((g) => g.id === id);
              return s ? <GrafikAnalitik key={`${id}-${jumlahBulan}`} s={s} /> : null;
            })}
          </div>
        </Reveal>
      ))}
    </div>
  );
}
