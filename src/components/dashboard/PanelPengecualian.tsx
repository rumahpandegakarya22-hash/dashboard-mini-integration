import Link from 'next/link';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { ambilPengecualian } from '@/lib/pengecualian/ambil';

/** Management by exception di atas Overview owner. Server Component; hanya dipasang untuk role owner. */
export default async function PanelPengecualian() {
  const hasil = await ambilPengecualian().catch((e) => {
    console.error('[pengecualian] gagal memuat:', e);
    return null;
  });
  // Gagal memuat tidak boleh terlihat seperti "aman".
  if (!hasil) {
    return (
      <section className="card mbe mbe--lewat" role="alert">
        Peringatan gagal dimuat. Kondisi saat ini belum bisa dinilai; coba muat ulang.
      </section>
    );
  }

  const lewat = hasil.daftar.filter((x) => x.status === 'lewat');
  const takDinilai = hasil.daftar.filter((x) => x.status === 'tak-dinilai');
  return (
    <section className={`card mbe${lewat.length ? ' mbe--lewat' : ''}`} aria-label="Peringatan management by exception">
      <div className="mbe__kepala">
        {lewat.length ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
        <h2>{lewat.length ? `${lewat.length} peringatan lewat batas` : 'Tidak ada pengecualian'}</h2>
        <small>per {hasil.per}</small>
        <Link href="/dashboard/target">Atur batas</Link>
      </div>
      {lewat.length > 0 && (
        <ul className="mbe__daftar">
          {lewat.map((x) => (
            <li key={x.id}>
              <details>
                <summary>
                  <b>{x.jumlah}</b>
                  <span>
                    {x.judul}
                    <small>{x.batas}</small>
                  </span>
                </summary>
                <ul>
                  {x.rincian.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
                {x.catatan && <p>{x.catatan}</p>}
                {x.href && <Link href={x.href}>Buka data</Link>}
              </details>
            </li>
          ))}
        </ul>
      )}
      {takDinilai.length > 0 && <p className="mbe__catatan">Belum bisa dinilai: {takDinilai.map((x) => x.judul).join(', ')}.</p>}
    </section>
  );
}
