import type { WorkOrderRow } from '@/lib/joblist';
import { fmtTanggal } from '@/lib/format-tanggal';

/** Hasil work order yang diajukan ke Owner: notifikasi di beranda pengirim. */
export default function PengajuanSaya({ rows }: { rows: WorkOrderRow[] }) {
  if (!rows.length) return null;
  return (
    <section aria-label="Pengajuan saya">
      <h2 className="section-title">Pengajuan saya</h2>
      <div className="card wo-pengajuan">
        {rows.map((r) => (
          <div key={r.id} className="wo-pengajuan-baris">
            <div>
              <strong>{r.lokasiItem}</strong>
              <div className="muted">Diajukan {fmtTanggal(r.tanggalInput)}</div>
              {r.alasan && <div>Alasan: {r.alasan}</div>}
            </div>
            <span className={`prio-badge ${r.keputusan === 'Ditolak' ? 'hot' : ''}`}>
              {r.keputusan ?? (r.status === 'Complete' ? 'Selesai' : 'Menunggu Owner')}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
