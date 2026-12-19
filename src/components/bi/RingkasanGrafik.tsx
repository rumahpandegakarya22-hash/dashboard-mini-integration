'use client';

import { Area, AreaChart, Bar, CartesianGrid, ComposedChart, Line, LineChart, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/bi/ui/chart';
import { persen, rpPenuh, rpRingkas } from './format';

export interface TitikBulan { bulan: string; okupansi: number | null; revpar: number | null; pendapatan: number | null; beban: number | null; noi: number | null; collection: number | null; margin: number | null }

const sumbuX = { dataKey: 'bulan', tickLine: false, axisLine: false, tickMargin: 8, tickFormatter: (b: string) => b.slice(2) } as const;
const grid = <CartesianGrid vertical={false} />;
const uang = (n: number) => rpPenuh(n);
const pct = (n: number) => persen(n);

function Kotak({ judul, deskripsi, children }: { judul: string; deskripsi: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col">
      <CardHeader><CardTitle>{judul}</CardTitle><CardDescription>{deskripsi}</CardDescription></CardHeader>
      <CardContent className="flex-1">{children}</CardContent>
    </Card>
  );
}

export default function RingkasanGrafik({ data }: { data: TitikBulan[] }) {
  const cUang: ChartConfig = {
    pendapatan: { label: 'Pendapatan', color: 'rgb(var(--chart-1))', format: uang },
    beban: { label: 'Beban', color: 'rgb(var(--chart-3))', format: uang },
    noi: { label: 'NOI', color: 'rgb(var(--chart-4))', format: uang }
  };
  const cPct: ChartConfig = {
    okupansi: { label: 'Okupansi', color: 'rgb(var(--chart-2))', format: pct },
    collection: { label: 'Collection', color: 'rgb(var(--chart-5))', format: pct }
  };
  const cRevpar: ChartConfig = { revpar: { label: 'RevPAR', color: 'rgb(var(--chart-1))', format: uang } };
  const cMargin: ChartConfig = { margin: { label: 'Margin NOI', color: 'rgb(var(--chart-4))', format: pct } };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Kotak judul="Pendapatan, beban, dan NOI" deskripsi="Per bulan, dalam rupiah.">
        <ChartContainer config={cUang}>
          <ComposedChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
            {grid}
            <XAxis {...sumbuX} />
            <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={rpRingkas} />
            <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar dataKey="pendapatan" fill="var(--color-pendapatan)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="beban" fill="var(--color-beban)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Line dataKey="noi" type="monotone" stroke="var(--color-noi)" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ChartContainer>
      </Kotak>
      <Kotak judul="Okupansi dan collection" deskripsi="Persentase kamar terisi dan tagihan yang tertagih.">
        <ChartContainer config={cPct}>
          <LineChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
            {grid}
            <XAxis {...sumbuX} />
            <YAxis tickLine={false} axisLine={false} width={40} domain={[0, 100]} tickFormatter={(n: number) => `${n}%`} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            <Line dataKey="okupansi" type="monotone" stroke="var(--color-okupansi)" strokeWidth={2} dot={false} connectNulls />
            <Line dataKey="collection" type="monotone" stroke="var(--color-collection)" strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls />
          </LineChart>
        </ChartContainer>
      </Kotak>
      <Kotak judul="RevPAR" deskripsi="Pendapatan per kamar tersedia.">
        <ChartContainer config={cRevpar}>
          <AreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
            <defs>
              <linearGradient id="gRevpar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-revpar)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--color-revpar)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {grid}
            <XAxis {...sumbuX} />
            <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={rpRingkas} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Area dataKey="revpar" type="monotone" stroke="var(--color-revpar)" strokeWidth={2} fill="url(#gRevpar)" connectNulls />
          </AreaChart>
        </ChartContainer>
      </Kotak>
      <Kotak judul="Margin NOI" deskripsi="NOI dibagi pendapatan, per bulan.">
        <ChartContainer config={cMargin}>
          <AreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
            <defs>
              <linearGradient id="gMargin" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-margin)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--color-margin)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {grid}
            <XAxis {...sumbuX} />
            <YAxis tickLine={false} axisLine={false} width={40} tickFormatter={(n: number) => `${n}%`} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Area dataKey="margin" type="monotone" stroke="var(--color-margin)" strokeWidth={2} fill="url(#gMargin)" connectNulls />
          </AreaChart>
        </ChartContainer>
      </Kotak>
    </div>
  );
}
