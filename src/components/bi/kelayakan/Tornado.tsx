'use client';

import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/bi/ui/chart';
import { rpRingkas } from '@/lib/bi/kalkulator/format';
import type { SensitivitasBaris } from '@/lib/bi/kelayakan/skenario';

const NAMA = { pendapatan: 'Pendapatan', biaya: 'Biaya', modal: 'Modal awal', diskonto: 'Diskonto' } as const;
const CFG: ChartConfig = {
  rendah: { label: 'Sisi rendah', color: 'rgb(var(--chart-4))', format: (n) => rpRingkas(n) },
  tinggi: { label: 'Sisi tinggi', color: 'rgb(var(--chart-1))', format: (n) => rpRingkas(n) }
};

/** Selisih NPV terhadap NPV dasar: kiri = sisi rendah, kanan = sisi tinggi. */
export default function Tornado({ baris, dasar }: { baris: SensitivitasBaris[]; dasar: number }) {
  const data = baris.map((b) => ({ nama: NAMA[b.variabel], rendah: b.npvRendah - dasar, tinggi: b.npvTinggi - dasar }));
  return (
    <div className="flex flex-col gap-2">
      <ChartContainer config={CFG} className="h-56">
        <BarChart data={data} layout="vertical" stackOffset="sign" margin={{ left: 8, right: 8 }}>
          <CartesianGrid horizontal={false} />
          <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={rpRingkas} />
          <YAxis type="category" dataKey="nama" tickLine={false} axisLine={false} width={84} />
          <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
          <ReferenceLine x={0} stroke="rgb(var(--muted-foreground))" />
          <Bar dataKey="rendah" stackId="a" fill="var(--color-rendah)" radius={2} />
          <Bar dataKey="tinggi" stackId="a" fill="var(--color-tinggi)" radius={2} />
        </BarChart>
      </ChartContainer>
      <p className="text-xs text-muted-foreground">Garis tengah = NPV dasar ({rpRingkas(dasar)}). Nilai menunjukkan selisih terhadap NPV dasar.</p>
    </div>
  );
}
