import ChartCard from '@/components/charts/ChartCard';
import Bars from '@/components/charts/Bars';
import { BarStopsOwner } from '@/components/dashboard/BarStops';
import { rp, rpRingkas } from '@/lib/bi/kalkulator/format';
import type { bandingSegmen, kurvaKemauanMembayar, posisiHarga } from '@/lib/bi/evaluasi/harga-segmen';
import { teksMetrik } from '@/components/bi/kelayakan/format';
import { Catatan, KORELASI } from './Catatan';

export interface DataHargaSegmen {
  baris: { tipe: string; harga: number; posisi: ReturnType<typeof posisiHarga> }[];
  kurva: ReturnType<typeof kurvaKemauanMembayar>;
  segmen: ReturnType<typeof bandingSegmen>;
  nBudget: number;
  tanpaBudget: number;
}

export default function TabHargaSegmen({ d }: { d: DataHargaSegmen }) {
  return (
    <div>
      <p className="muted">Calon penyewa 90 hari terakhir: {d.nBudget} menyebut budget, {d.tanpaBudget} tanpa budget (tidak ikut dihitung).</p>
      {d.baris.length === 0 ? <p>Belum ada riwayat harga untuk dibandingkan.</p> : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={{ textAlign: 'left' }}>Tipe</th><th>Harga berlaku</th><th>Calon penyewa yang mampu</th><th>Selisih dari median budget</th></tr></thead>
          <tbody>
            {d.baris.map((b) => (
              <tr key={b.tipe}>
                <td>{b.tipe}</td>
                <td style={{ textAlign: 'right' }}>{rp(b.harga)}</td>
                <td style={{ textAlign: 'right' }}>{b.posisi.cukup ? teksMetrik(b.posisi.persenMampu, 'persen') : `data belum cukup (${b.posisi.n} dari 20 sampel)`}</td>
                <td style={{ textAlign: 'right' }}>{b.posisi.cukup ? teksMetrik(b.posisi.selisihMedianPct, 'persen') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {d.kurva.length > 0 && (
        <div className="grid mt">
          <ChartCard title="Kurva kemauan membayar (estimasi niat, bukan perilaku)">
            <Bars cats={d.kurva.map((k) => rpRingkas(k.harga))} vals={d.kurva.map((k) => Math.round(k.persen))} gradId="evKurva" gradStops={<BarStopsOwner />} unit="%" />
          </ChartCard>
        </div>
      )}
      <h3 style={{ fontSize: 14, marginTop: 16 }}>Pendapatan sewa per segmen</h3>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={{ textAlign: 'left' }}>Segmen</th><th>Tagihan per hari terisi*</th><th>Hari terisi</th><th>Porsi</th></tr></thead>
        <tbody>
          {d.segmen.map((s) => (
            <tr key={s.segmen}><td>{s.segmen}</td><td style={{ textAlign: 'right' }}>{s.tarifPerHari === null ? 'tidak terdefinisi' : rp(s.tarifPerHari)}</td><td style={{ textAlign: 'right' }}>{s.hariTerisi}</td><td style={{ textAlign: 'right' }}>{teksMetrik(s.porsiPct, 'persen')}</td></tr>
          ))}
        </tbody>
      </table>
      <Catatan teks={`*Tagihan sewa bisa memuat listrik dan denda, jadi lebih tinggi dari tarif kamar murni. ${KORELASI} Budget adalah niat yang diucapkan calon penyewa, bukan harga yang benar-benar mereka bayar.`} />
    </div>
  );
}
