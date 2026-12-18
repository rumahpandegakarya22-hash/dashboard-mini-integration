'use client';

import ChartCard from '@/components/charts/ChartCard';
import AreaLine from '@/components/charts/AreaLine';
import Bars from '@/components/charts/Bars';
import { BarStopsOwner } from '@/components/dashboard/BarStops';
import { rpRingkas } from '@/lib/bi/kalkulator/format';
import type { HasilKelayakan as Hasil } from '@/lib/bi/kelayakan/hitung';
import type { NamaSkenario } from '@/lib/bi/kelayakan/tipe';
import { teksMetrik } from './format';
import Tornado from './Tornado';

const NAMA: Record<NamaSkenario, string> = { optimistis: 'Optimistis', dasar: 'Dasar', pesimistis: 'Pesimistis' };
const URUT: NamaSkenario[] = ['optimistis', 'dasar', 'pesimistis'];

function Kartu({ label, nilai, sub }: { label: string; nilai: string; sub?: string }) {
  return (
    <article className="stat-card">
      <span className="stat-card__head"><span className="stat-card__label">{label}</span></span>
      <span className="stat-card__value">{nilai}</span>
      {sub && <span className="stat-card__sub">{sub}</span>}
    </article>
  );
}

/** Kosong = semua arus nol: tampilkan ajakan mengisi data, bukan angka nol yang tampak seperti hasil. */
export default function HasilKelayakan({ hasil }: { hasil: Hasil }) {
  const dasar = hasil.skenario.dasar;
  if (URUT.every((n) => hasil.skenario[n].arus.every((x) => x === 0))) {
    return <p className="muted">Isi data untuk melihat hasil.</p>;
  }
  // Ringkas sumbu bulan supaya grafik tidak penuh label (maks ±40 titik).
  const langkah = Math.max(1, Math.ceil(dasar.arus.length / 40));
  const idx = dasar.arus.map((_, i) => i).filter((i) => i % langkah === 0 || i === dasar.arus.length - 1);
  const mc = hasil.monteCarlo;

  return (
    <div>
      {URUT.map((n) => {
        const m = hasil.skenario[n];
        return (
          <section key={n} style={{ marginBottom: 16 }}>
            <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>{NAMA[n]}</h3>
            <div className="stat-grid">
              <Kartu label="NPV" nilai={teksMetrik(m.npv, 'rp')} />
              <Kartu label="IRR tahunan" nilai={teksMetrik(m.irrTahunan === null ? null : m.irrTahunan * 100, 'persen')} />
              <Kartu label="Balik modal" nilai={teksMetrik(m.paybackBulan, 'bulan')} />
              <Kartu label="ROI" nilai={teksMetrik(m.roiPct, 'persen')} />
            </div>
          </section>
        );
      })}

      <div className="grid mt">
        <ChartCard title="Arus kas kumulatif" legend={[{ t: 'Optimistis', c: 'var(--teal)' }, { t: 'Dasar', c: 'var(--text-2)' }, { t: 'Pesimistis', c: '#e0a13a' }]}>
          <AreaLine
            seriesList={URUT.map((n) => idx.map((i) => Math.round(hasil.skenario[n].kumulatif[i])))}
            xLabels={idx.map((i) => `Bln ${i}`)}
            names={URUT.map((n) => NAMA[n])}
            unit="Rp"
            gradId="klyKum"
          />
        </ChartCard>
      </div>

      {mc && (
        <div className="grid mt">
          <ChartCard title={`Sebaran NPV (${mc.iterasi.toLocaleString('id-ID')} simulasi)`}>
            <Bars
              cats={mc.histogram.map((h) => rpRingkas((h.dari + h.sampai) / 2))}
              vals={mc.histogram.map((h) => h.jumlah)}
              gradId="klyMc"
              gradStops={<BarStopsOwner />}
            />
          </ChartCard>
          <p className="muted">
            Peluang NPV negatif {(mc.probNpvNegatif * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}% · NPV P5 {teksMetrik(mc.npv.p5, 'rp')} · P50 {teksMetrik(mc.npv.p50, 'rp')} · P95 {teksMetrik(mc.npv.p95, 'rp')}
            {mc.irrTahunan.tidakTerdefinisi > 0 && ` · IRR tidak terdefinisi pada ${(mc.irrTahunan.tidakTerdefinisi * 100).toLocaleString('id-ID', { maximumFractionDigits: 0 })}% simulasi`}
          </p>
        </div>
      )}

      <div className="grid mt">
        <ChartCard title="Sensitivitas NPV (±20%, skenario dasar)">
          <Tornado baris={hasil.sensitivitas} dasar={dasar.npv} />
        </ChartCard>
      </div>

      <p className="muted" style={{ fontSize: 12 }}>
        Model disederhanakan: pajak = persen × laba bulanan positif, tanpa penyusutan dan tanpa kompensasi rugi. Angka awal skenario adalah pilihan rencana, ubah sesuai keyakinan Anda.
      </p>
    </div>
  );
}
