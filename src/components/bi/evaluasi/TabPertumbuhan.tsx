'use client';

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/bi/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/bi/ui/table';
import { rp, rpRingkas } from '@/lib/bi/kalkulator/format';
import type { cukupUntukYoY, dekomposisiPendapatan, yoy } from '@/lib/bi/evaluasi/pertumbuhan';
import { teksMetrik } from '@/components/bi/kelayakan/format';
import { Catatan, Kartu, KORELASI } from './Catatan';

export interface DataPertumbuhan {
  kecukupan: ReturnType<typeof cukupUntukYoY>;
  yoyPendapatan: ReturnType<typeof yoy>;
  yoyOkupansi: ReturnType<typeof yoy>;
  dekomposisi: { bulan: string; hasil: NonNullable<ReturnType<typeof dekomposisiPendapatan>> } | null;
}

const CFG: ChartConfig = {
  ini: { label: 'Tahun ini', color: 'rgb(var(--chart-1))', format: (n) => rp(n) },
  lalu: { label: 'Tahun lalu', color: 'rgb(var(--chart-5))', format: (n) => rp(n) }
};

export default function TabPertumbuhan({ d }: { d: DataPertumbuhan }) {
  if (!d.kecukupan.cukup) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-2 p-6">
          <p className="text-sm">Belum cukup data untuk pertumbuhan tahunan: terkumpul {d.kecukupan.bulanTerkumpul} dari {d.kecukupan.dibutuhkan} bulan.</p>
          <Catatan teks="Perbandingan tahun ke tahun butuh bulan yang sama di dua tahun berbeda. Data bulanan terisi setiap kali 'Segarkan data' dijalankan." />
        </CardContent>
      </Card>
    );
  }
  const terakhir = d.yoyPendapatan.slice(-12);
  const ada = terakhir.filter((x) => x.tahunLalu !== null);
  return (
    <>
      {d.dekomposisi && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Kartu label={`Selisih sewa ${d.dekomposisi.bulan} vs tahun lalu`} nilai={rp(d.dekomposisi.hasil.total)} />
          <Kartu label="Karena kamar terisi (volume)" nilai={rp(d.dekomposisi.hasil.volume)} />
          <Kartu label="Karena tarif per hari" nilai={rp(d.dekomposisi.hasil.tarif)} />
        </div>
      )}
      {ada.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Pendapatan: bulan ini vs bulan sama tahun lalu</CardTitle><CardDescription>12 bulan terakhir yang punya pembanding.</CardDescription></CardHeader>
          <CardContent>
            <ChartContainer config={CFG}>
              <BarChart data={ada.map((x) => ({ bulan: x.bulan, ini: x.nilai ?? 0, lalu: x.tahunLalu ?? 0 }))} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="bulan" tickLine={false} axisLine={false} tickMargin={8} />
                <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={rpRingkas} />
                <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="lalu" fill="var(--color-lalu)" radius={[3, 3, 0, 0]} maxBarSize={28} />
                <Bar dataKey="ini" fill="var(--color-ini)" radius={[3, 3, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Rincian per bulan</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>Bulan</TableHead><TableHead className="text-right">Pendapatan</TableHead><TableHead className="text-right">Tahun lalu</TableHead><TableHead className="text-right">Pertumbuhan</TableHead><TableHead className="text-right">Okupansi</TableHead></TableRow></TableHeader>
            <TableBody>
              {terakhir.map((x, i) => (
                <TableRow key={x.bulan} className="tabular">
                  <TableCell className="font-sans">{x.bulan}</TableCell>
                  <TableCell className="text-right">{x.nilai === null ? '—' : rp(x.nilai)}</TableCell>
                  <TableCell className="text-right">{x.tahunLalu === null ? '—' : rp(x.tahunLalu)}</TableCell>
                  <TableCell className="text-right">{teksMetrik(x.persen, 'persen')}</TableCell>
                  <TableCell className="text-right">{teksMetrik(d.yoyOkupansi.slice(-12)[i]?.nilai ?? null, 'persen')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Catatan teks={KORELASI} />
    </>
  );
}
