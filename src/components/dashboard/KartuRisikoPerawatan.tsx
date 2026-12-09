import { CircleAlert, CircleCheck } from 'lucide-react';
import { muatKri } from '@/lib/kri/muat';
import { ringkasKri } from '@/lib/kri/hitung';

/** Ringkasan KRI di Overview Owner. Server Component; hanya dipasang untuk role owner. */
export default async function KartuRisikoPerawatan() {
  const hasil = await muatKri();
  if (!hasil) {
    return (
      <section className="card mbe mbe--lewat" role="alert">
        Risiko perawatan gagal dimuat. Kondisinya belum bisa dinilai; coba muat ulang.
      </section>
    );
  }
  const r = ringkasKri(hasil);
  const lewat = r.lewat > 0;
  return (
    <section className={`card mbe${lewat ? ' mbe--lewat' : ''}`} aria-label="Risiko perawatan">
      <div className="mbe__kepala">
        {lewat ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
        <h2>Risiko Perawatan</h2>
        <small>{r.lewat} lewat · {r.akan_datang} akan datang · {r.aman} aman</small>
        <a href="/ops/admin/risiko-perawatan">Buka rincian</a>
      </div>
      {hasil.filter((h) => h.status !== 'aman').length > 0 && (
        <ul className="mbe__catatan" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          {hasil.filter((h) => h.status !== 'aman').slice(0, 5).map((h) => (
            <li key={h.aturan.id}>
              {h.aturan.nama}: {h.status === 'lewat' ? `lewat ${-h.sisaHari} hari` : h.sisaHari === 0 ? 'jatuh tempo hari ini' : `${h.sisaHari} hari lagi`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
