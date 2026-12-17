import ChartCard from '@/components/charts/ChartCard';
import AreaLine from '@/components/charts/AreaLine';
import { rp } from '@/lib/bi/kalkulator/format';
import type { cukupUntukYoY, dekomposisiPendapatan, yoy } from '@/lib/bi/evaluasi/pertumbuhan';
import { teksMetrik } from '@/components/bi/kelayakan/format';
import { Catatan, Kartu, KORELASI } from './Catatan';

export interface DataPertumbuhan {
  kecukupan: ReturnType<typeof cukupUntukYoY>;
  yoyPendapatan: ReturnType<typeof yoy>;
  yoyOkupansi: ReturnType<typeof yoy>;
  dekomposisi: { bulan: string; hasil: NonNullable<ReturnType<typeof dekomposisiPendapatan>> } | null;
}

export default function TabPertumbuhan({ d }: { d: DataPertumbuhan }) {
  if (!d.kecukupan.cukup) {
    return (
      <div>
        <p>Belum cukup data untuk pertumbuhan tahunan: terkumpul {d.kecukupan.bulanTerkumpul} dari {d.kecukupan.dibutuhkan} bulan.</p>
        <Catatan teks="Perbandingan tahun ke tahun butuh bulan yang sama di dua tahun berbeda. Data bulanan terisi setiap kali 'Segarkan data' dijalankan." />
      </div>
    );
  }
  const terakhir = d.yoyPendapatan.slice(-12);
  const ada = terakhir.filter((x) => x.tahunLalu !== null);
  return (
    <div>
      {d.dekomposisi && (
        <div className="stat-grid">
          <Kartu label={`Selisih sewa ${d.dekomposisi.bulan} vs tahun lalu`} nilai={rp(d.dekomposisi.hasil.total)} />
          <Kartu label="Karena kamar terisi (volume)" nilai={rp(d.dekomposisi.hasil.volume)} />
          <Kartu label="Karena tarif per hari" nilai={rp(d.dekomposisi.hasil.tarif)} />
        </div>
      )}
      {ada.length > 0 && (
        <div className="grid mt">
          <ChartCard title="Pendapatan: bulan ini vs bulan sama tahun lalu" legend={[{ t: 'Tahun ini', c: 'var(--teal)' }, { t: 'Tahun lalu', c: 'var(--text-2)' }]}>
            <AreaLine seriesList={[ada.map((x) => x.nilai ?? 0), ada.map((x) => x.tahunLalu ?? 0)]} xLabels={ada.map((x) => x.bulan)} names={['Tahun ini', 'Tahun lalu']} unit="Rp" gradId="evYoy" />
          </ChartCard>
        </div>
      )}
      <table style={{ width: '100%', marginTop: 16, borderCollapse: 'collapse' }}>
        <thead><tr><th style={{ textAlign: 'left' }}>Bulan</th><th>Pendapatan</th><th>Tahun lalu</th><th>Pertumbuhan</th><th>Okupansi</th></tr></thead>
        <tbody>
          {terakhir.map((x, i) => (
            <tr key={x.bulan}>
              <td>{x.bulan}</td>
              <td style={{ textAlign: 'right' }}>{x.nilai === null ? '—' : rp(x.nilai)}</td>
              <td style={{ textAlign: 'right' }}>{x.tahunLalu === null ? '—' : rp(x.tahunLalu)}</td>
              <td style={{ textAlign: 'right' }}>{teksMetrik(x.persen, 'persen')}</td>
              <td style={{ textAlign: 'right' }}>{teksMetrik(d.yoyOkupansi.slice(-12)[i]?.nilai ?? null, 'persen')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Catatan teks={KORELASI} />
    </div>
  );
}
