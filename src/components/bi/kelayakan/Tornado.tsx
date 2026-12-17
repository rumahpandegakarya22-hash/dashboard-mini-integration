import { rpRingkas } from '@/lib/bi/kalkulator/format';
import type { SensitivitasBaris } from '@/lib/bi/kelayakan/skenario';

const NAMA = { pendapatan: 'Pendapatan', biaya: 'Biaya', modal: 'Modal awal', diskonto: 'Diskonto' } as const;

/** Batang dari NPV dasar: kiri = sisi rendah, kanan = sisi tinggi. */
export default function Tornado({ baris, dasar }: { baris: SensitivitasBaris[]; dasar: number }) {
  const maks = Math.max(1, ...baris.flatMap((b) => [Math.abs(b.npvRendah - dasar), Math.abs(b.npvTinggi - dasar)]));
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {baris.map((b) => (
        <div key={b.variabel} style={{ display: 'grid', gridTemplateColumns: '90px 1fr', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span>{NAMA[b.variabel]}</span>
          <div style={{ position: 'relative', height: 22, background: 'var(--surface-2, rgba(128,128,128,.12))', borderRadius: 4 }} title={`${rpRingkas(b.npvRendah)} sampai ${rpRingkas(b.npvTinggi)}`}>
            <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'currentColor', opacity: 0.4 }} />
            <div style={{ position: 'absolute', top: 3, bottom: 3, borderRadius: 3, background: 'var(--teal)', left: `${50 + (Math.min(b.npvRendah - dasar, 0) / maks) * 50}%`, right: `${50 - (Math.max(b.npvTinggi - dasar, 0) / maks) * 50}%` }} />
          </div>
        </div>
      ))}
      <span className="muted" style={{ fontSize: 12 }}>Garis tengah = NPV dasar ({rpRingkas(dasar)}).</span>
    </div>
  );
}
