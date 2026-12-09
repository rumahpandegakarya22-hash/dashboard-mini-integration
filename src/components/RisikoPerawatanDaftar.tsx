import { AlarmClock, CircleAlert, CircleCheck, TriangleAlert, type LucideIcon } from 'lucide-react';
import { fmtTanggal } from '@/lib/format-tanggal';
import type { HasilKri, StatusKri } from '@/lib/kri/hitung';

const TAMPIL: Record<StatusKri, { ikon: LucideIcon; label: string }> = {
  lewat: { ikon: TriangleAlert, label: 'Lewat' },
  akan_datang: { ikon: AlarmClock, label: 'Akan datang' },
  aman: { ikon: CircleCheck, label: 'Aman' },
};

export const selisihTeks = (sisa: number) => (sisa < 0 ? `lewat ${-sisa} hari` : sisa === 0 ? 'hari ini' : `${sisa} hari lagi`);

/** `hasil` null = gagal dibaca. */
export default function RisikoPerawatanDaftar({ hasil }: { hasil: HasilKri[] | null }) {
  if (!hasil) {
    return (
      <div className="banner error" role="alert">
        <CircleAlert size={16} />
        <span>Risiko perawatan gagal dimuat. Muat ulang halaman; jangan anggap semua aman.</span>
      </div>
    );
  }
  if (!hasil.length) return <div className="card"><p className="muted">Belum ada aturan KRI aktif. Owner dapat menambahkannya di Aturan KRI.</p></div>;

  return (
    <ul className="risiko-daftar">
      {hasil.map((h) => {
        const { ikon: Ikon, label } = TAMPIL[h.status];
        return (
          <li key={h.aturan.id} className={`card risiko-item ${h.status}`}>
            <Ikon size={20} aria-hidden />
            <div>
              <strong>{h.aturan.nama}</strong>
              <small className="muted">
                {h.aturan.fasilitas}{h.aturan.jenisPerawatan ? ` · ${h.aturan.jenisPerawatan}` : ''}
              </small>
              <small>Terakhir dilakukan {fmtTanggal(h.terakhir)} · jatuh tempo {fmtTanggal(h.jatuhTempo)}</small>
            </div>
            <span className="risiko-status">
              <b>{label}</b>
              <small>{selisihTeks(h.sisaHari)}</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
