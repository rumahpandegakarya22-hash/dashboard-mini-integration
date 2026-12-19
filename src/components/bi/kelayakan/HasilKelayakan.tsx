'use client';

import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/bi/ui/chart';
import { rpRingkas } from '@/lib/bi/kalkulator/format';
import type { HasilKelayakan as Hasil } from '@/lib/bi/kelayakan/hitung';
import type { NamaSkenario } from '@/lib/bi/kelayakan/tipe';
import { cn } from '@/lib/utils';
import { teksMetrik } from './format';
import Tornado from './Tornado';

const NAMA: Record<NamaSkenario, string> = { optimistis: 'Optimistis', dasar: 'Dasar', pesimistis: 'Pesimistis' };
const URUT: NamaSkenario[] = ['optimistis', 'dasar', 'pesimistis'];
const WARNA: Record<NamaSkenario, string> = { optimistis: 'rgb(var(--chart-4))', dasar: 'rgb(var(--chart-1))', pesimistis: 'rgb(var(--chart-3))' };
const CFG_KUM: ChartConfig = Object.fromEntries(URUT.map((n) => [n, { label: NAMA[n], color: WARNA[n], format: (v: number) => rpRingkas(v) }]));

/** Kosong = semua arus nol: tampilkan ajakan mengisi data, bukan angka nol yang tampak seperti hasil. */
export default function HasilKelayakan({ hasil }: { hasil: Hasil }) {
  const dasar = hasil.skenario.dasar;
  if (URUT.every((n) => hasil.skenario[n].arus.every((x) => x === 0))) {
    return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Isi data untuk melihat hasil.</p>;
  }
  // Ringkas sumbu bulan supaya grafik tidak penuh label (maks ±40 titik).
  const langkah = Math.max(1, Math.ceil(dasar.arus.length / 40));
  const idx = dasar.arus.map((_, i) => i).filter((i) => i % langkah === 0 || i === dasar.arus.length - 1);
  const kum = idx.map((i) => ({ bulan: i, optimistis: Math.round(hasil.skenario.optimistis.kumulatif[i]), dasar: Math.round(hasil.skenario.dasar.kumulatif[i]), pesimistis: Math.round(hasil.skenario.pesimistis.kumulatif[i]) }));
  const mc = hasil.monteCarlo;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {URUT.map((n) => {
          const m = hasil.skenario[n];
          return (
            <Card key={n}>
              <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: WARNA[n] }} />{NAMA[n]}</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-2 gap-x-3 gap-y-3">
                {[['NPV', teksMetrik(m.npv, 'rp'), m.npv < 0], ['IRR tahunan', teksMetrik(m.irrTahunan === null ? null : m.irrTahunan * 100, 'persen'), false], ['Balik modal', teksMetrik(m.paybackBulan, 'bulan'), false], ['ROI', teksMetrik(m.roiPct, 'persen'), false]].map(([l, v, neg]) => (
                  <div key={l as string} className="min-w-0">
                    <div className="text-xs text-muted-foreground">{l as string}</div>
                    <div className={cn('tabular break-words text-sm font-semibold', neg && 'text-destructive')}>{v as string}</div>
                  </div>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Arus kas kumulatif</CardTitle><CardDescription>Per bulan sejak awal, tiga skenario.</CardDescription></CardHeader>
          <CardContent>
            <ChartContainer config={CFG_KUM} className="h-64">
              <AreaChart data={kum} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="bulan" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(n: number) => `Bln ${n}`} minTickGap={24} />
                <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={rpRingkas} />
                <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => `Bulan ${l}`} />} />
                <ChartLegend content={<ChartLegendContent />} />
                {URUT.map((n) => <Area key={n} dataKey={n} type="monotone" stroke={`var(--color-${n})`} strokeWidth={2} fill={`var(--color-${n})`} fillOpacity={n === 'dasar' ? 0.12 : 0} />)}
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Sensitivitas NPV (±20%, skenario dasar)</CardTitle><CardDescription>Variabel mana yang paling menggeser hasil.</CardDescription></CardHeader>
          <CardContent><Tornado baris={hasil.sensitivitas} dasar={dasar.npv} /></CardContent>
        </Card>
      </div>

      {mc && (
        <Card>
          <CardHeader><CardTitle>{`Sebaran NPV (${mc.iterasi.toLocaleString('id-ID')} simulasi)`}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <ChartContainer config={{ jumlah: { label: 'Jumlah simulasi', color: 'rgb(var(--chart-1))' } }} className="h-56">
              <BarChart data={mc.histogram.map((h) => ({ nilai: rpRingkas((h.dari + h.sampai) / 2), jumlah: h.jumlah }))} margin={{ left: 0, right: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="nilai" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
                <YAxis tickLine={false} axisLine={false} width={40} />
                <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
                <Bar dataKey="jumlah" fill="var(--color-jumlah)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ChartContainer>
            <p className="text-xs text-muted-foreground">
              Peluang NPV negatif {(mc.probNpvNegatif * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}% · NPV P5 {teksMetrik(mc.npv.p5, 'rp')} · P50 {teksMetrik(mc.npv.p50, 'rp')} · P95 {teksMetrik(mc.npv.p95, 'rp')}
              {mc.irrTahunan.tidakTerdefinisi > 0 && ` · IRR tidak terdefinisi pada ${(mc.irrTahunan.tidakTerdefinisi * 100).toLocaleString('id-ID', { maximumFractionDigits: 0 })}% simulasi`}
            </p>
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        Model disederhanakan: pajak = persen × laba bulanan positif, tanpa penyusutan dan tanpa kompensasi rugi. Angka awal skenario adalah pilihan rencana, ubah sesuai keyakinan Anda.
      </p>
    </div>
  );
}
