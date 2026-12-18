'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/bi/ui/chart';
import { Label } from '@/components/bi/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/bi/ui/table';
import { rpRingkas } from '@/lib/bi/kalkulator/format';
import type { RingkasanSkenario } from '@/lib/bi/kelayakan/simpan';
import { teksMetrik } from './format';

export default function BandingSkenario({ daftar }: { daftar: RingkasanSkenario[] }) {
  const [a, setA] = useState<number | ''>('');
  const [b, setB] = useState<number | ''>('');
  const ada = daftar.filter((s) => s.hasil);
  const dua = [a, b].map((id) => ada.find((s) => s.id === id));
  if (ada.length < 2) return <p className="text-sm text-muted-foreground">Simpan minimal dua skenario untuk membandingkan.</p>;
  const pilih = (v: number | '', set: (x: number | '') => void, label: string) => (
    <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5">
      <Label asChild><span>{label}</span></Label>
      <select value={v} onChange={(e) => set(e.target.value ? Number(e.target.value) : '')}>
        <option value="">— pilih —</option>
        {ada.map((s) => <option key={s.id} value={s.id}>{s.nama}</option>)}
      </select>
    </label>
  );
  const [sa, sb] = dua;
  const baris = sa && sb ? ([
    ['NPV', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.npv, 'rp')],
    ['IRR tahunan', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.irrTahunan === null ? null : s.hasil!.skenario.dasar.irrTahunan * 100, 'persen')],
    ['Balik modal', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.paybackBulan, 'bulan')],
    ['ROI', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.roiPct, 'persen')]
  ] as const) : [];
  const cfg: ChartConfig = {
    a: { label: sa?.nama ?? 'A', color: 'rgb(var(--chart-1))', format: (n) => rpRingkas(n) },
    b: { label: sb?.nama ?? 'B', color: 'rgb(var(--chart-3))', format: (n) => rpRingkas(n) }
  };

  return (
    <Card>
      <CardContent className="kalk-form flex flex-col gap-4 p-4">
        <div className="flex flex-wrap gap-3">{pilih(a, setA, 'Skenario A')}{pilih(b, setB, 'Skenario B')}</div>
        {sa && sb && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Table>
              <TableHeader><TableRow><TableHead>Dasar</TableHead><TableHead className="text-right">{sa.nama}</TableHead><TableHead className="text-right">{sb.nama}</TableHead></TableRow></TableHeader>
              <TableBody>
                {baris.map(([nama, f]) => (
                  <TableRow key={nama} className="tabular"><TableCell className="font-sans">{nama}</TableCell><TableCell className="text-right">{f(sa)}</TableCell><TableCell className="text-right">{f(sb)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
            <div>
              <CardHeader className="p-0 pb-2"><CardTitle>NPV skenario dasar</CardTitle></CardHeader>
              <ChartContainer config={cfg} className="h-44">
                <BarChart data={[{ n: 'NPV', a: sa.hasil!.skenario.dasar.npv, b: sb.hasil!.skenario.dasar.npv }]} margin={{ left: 0, right: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="n" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={rpRingkas} />
                  <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
                  <Bar dataKey="a" fill="var(--color-a)" radius={[4, 4, 0, 0]} maxBarSize={56} />
                  <Bar dataKey="b" fill="var(--color-b)" radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ChartContainer>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
