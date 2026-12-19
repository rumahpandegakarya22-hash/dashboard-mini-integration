'use client';

import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/bi/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/bi/ui/table';
import { angkaId, rp } from '@/lib/bi/kalkulator/format';
import type { elastisitasPerTipe, periksaKecukupan } from '@/lib/bi/evaluasi/elastisitas';
import { tafsirElastisitas } from '@/lib/bi/evaluasi/elastisitas';
import FormPeristiwa from './FormPeristiwa';
import { Catatan, KORELASI } from './Catatan';

export interface DataElastisitas {
  kecukupan: ReturnType<typeof periksaKecukupan>;
  hasil: ReturnType<typeof elastisitasPerTipe>;
  peristiwa: { id: number; tanggal: string; jenis: string; catatan: string }[];
  lokasi: string;
}

const teksE = (e: number | null) => (e === null ? 'tidak terdefinisi' : angkaId(e, 2));

export default function TabElastisitas({ d }: { d: DataElastisitas }) {
  const k = d.kecukupan;
  return (
    <>
      {k.cukup ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {d.hasil.map((t) => (
            <Card key={t.tipe}>
              <CardHeader><CardTitle>{t.tipe}: median {teksE(t.median)}</CardTitle><CardDescription>{tafsirElastisitas(t.median)}</CardDescription></CardHeader>
              <CardContent className="flex flex-col gap-4">
                <ChartContainer config={{ e: { label: 'Elastisitas', color: 'rgb(var(--chart-1))', format: (n) => angkaId(n, 2) } }} className="h-44">
                  <BarChart data={t.pasangan.filter((p) => p.e !== null).map((p) => ({ perubahan: p.ke.dari, e: p.e }))} margin={{ left: 0, right: 8, top: 8 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="perubahan" tickLine={false} axisLine={false} tickMargin={8} />
                    <YAxis tickLine={false} axisLine={false} width={36} />
                    <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
                    <ReferenceLine y={0} stroke="rgb(var(--muted-foreground))" />
                    <Bar dataKey="e" fill="var(--color-e)" radius={3} maxBarSize={40} />
                  </BarChart>
                </ChartContainer>
                <Table>
                  <TableHeader><TableRow><TableHead>Dari → ke</TableHead><TableHead className="text-right">Harga</TableHead><TableHead className="text-right">Elastisitas</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {t.pasangan.map((p) => (
                      <TableRow key={p.ke.dari} className="tabular"><TableCell className="font-sans">{p.dari.dari} → {p.ke.dari}</TableCell><TableCell className="text-right">{rp(p.dari.harga)} → {rp(p.ke.harga)}</TableCell><TableCell className="text-right">{p.e === null ? 'tidak dibandingkan' : `${teksE(p.e)} (${tafsirElastisitas(p.e)})`}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-2 p-6 text-sm">
            <p><strong>Belum cukup data untuk elastisitas.</strong> {k.perubahanTerkumpul} dari {k.perubahanDibutuhkan} perubahan harga yang layak dibandingkan sudah terkumpul.</p>
            {k.kurangProspek.length > 0 && <p className="text-muted-foreground">Prospek kurang dari 20 pada: {k.kurangProspek.join('; ')}.</p>}
            {k.terganggu.length > 0 && <p className="text-muted-foreground">Tidak dibandingkan karena ada peristiwa (renovasi, promosi, dll.) pada: {k.terganggu.join('; ')}.</p>}
            <p className="text-muted-foreground">Sementara itu, lihat kurva kemauan membayar di tab Harga vs Segmen (estimasi niat, bukan perilaku).</p>
          </CardContent>
        </Card>
      )}
      {k.cukup && (k.kurangProspek.length > 0 || k.terganggu.length > 0) && (
        <p className="text-sm text-muted-foreground">
          {k.terganggu.length > 0 && <>Tidak dibandingkan karena ada peristiwa pada: {k.terganggu.join('; ')}. </>}
          {k.kurangProspek.length > 0 && <>Prospek kurang dari 20 pada: {k.kurangProspek.join('; ')}.</>}
        </p>
      )}
      <FormPeristiwa lokasi={d.lokasi} daftar={d.peristiwa} />
      <Catatan teks={KORELASI} />
    </>
  );
}
