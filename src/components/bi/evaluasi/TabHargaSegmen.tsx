'use client';

import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/bi/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/bi/ui/table';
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
  const porsi = d.segmen.map((s) => ({ segmen: s.segmen, v: s.porsiPct !== null && Number.isFinite(s.porsiPct) ? Math.round(s.porsiPct * 10) / 10 : 0 }));
  return (
    <>
      <p className="text-sm text-muted-foreground">Calon penyewa 90 hari terakhir: {d.nBudget} menyebut budget, {d.tanpaBudget} tanpa budget (tidak ikut dihitung).</p>
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Kurva kemauan membayar</CardTitle><CardDescription>Estimasi niat, bukan perilaku.</CardDescription></CardHeader>
          <CardContent>
            {d.kurva.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Belum ada data budget.</p> : (
              <ChartContainer config={{ v: { label: 'Calon penyewa yang mampu', color: 'rgb(var(--chart-1))', format: (n) => `${n}%` } }} className="h-60">
                <AreaChart data={d.kurva.map((k) => ({ harga: rpRingkas(k.harga), v: Math.round(k.persen) }))} margin={{ left: 0, right: 8, top: 8 }}>
                  <defs><linearGradient id="gKurva" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-v)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--color-v)" stopOpacity={0.02} /></linearGradient></defs>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="harga" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis tickLine={false} axisLine={false} width={40} domain={[0, 100]} tickFormatter={(n: number) => `${n}%`} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area dataKey="v" type="monotone" stroke="var(--color-v)" strokeWidth={2} fill="url(#gKurva)" />
                </AreaChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Porsi pendapatan sewa per segmen</CardTitle><CardDescription>Dalam persen dari total tagihan sewa.</CardDescription></CardHeader>
          <CardContent>
            {porsi.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Belum ada data segmen.</p> : (
              <ChartContainer config={{ v: { label: 'Porsi', color: 'rgb(var(--chart-3))', format: (n) => `${n}%` } }} className="h-60">
                <BarChart data={porsi} margin={{ left: 0, right: 8, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="segmen" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis tickLine={false} axisLine={false} width={40} tickFormatter={(n: number) => `${n}%`} />
                  <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
                  <Bar dataKey="v" fill="var(--color-v)" radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Harga berlaku vs budget calon penyewa</CardTitle></CardHeader>
          <CardContent>
            {d.baris.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada riwayat harga untuk dibandingkan.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Tipe</TableHead><TableHead className="text-right">Harga berlaku</TableHead><TableHead className="text-right">Calon penyewa yang mampu</TableHead><TableHead className="text-right">Selisih dari median budget</TableHead></TableRow></TableHeader>
                <TableBody>
                  {d.baris.map((b) => (
                    <TableRow key={b.tipe} className="tabular">
                      <TableCell className="font-sans">{b.tipe}</TableCell>
                      <TableCell className="text-right">{rp(b.harga)}</TableCell>
                      <TableCell className="text-right">{b.posisi.cukup ? teksMetrik(b.posisi.persenMampu, 'persen') : `data belum cukup (${b.posisi.n} dari 20 sampel)`}</TableCell>
                      <TableCell className="text-right">{b.posisi.cukup ? teksMetrik(b.posisi.selisihMedianPct, 'persen') : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Pendapatan sewa per segmen</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>Segmen</TableHead><TableHead className="text-right">Tagihan per hari terisi*</TableHead><TableHead className="text-right">Hari terisi</TableHead><TableHead className="text-right">Porsi</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.segmen.map((s) => (
                  <TableRow key={s.segmen} className="tabular"><TableCell className="font-sans">{s.segmen}</TableCell><TableCell className="text-right">{s.tarifPerHari === null ? 'tidak terdefinisi' : rp(s.tarifPerHari)}</TableCell><TableCell className="text-right">{s.hariTerisi}</TableCell><TableCell className="text-right">{teksMetrik(s.porsiPct, 'persen')}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
      <Catatan teks={`*Tagihan sewa bisa memuat listrik dan denda, jadi lebih tinggi dari tarif kamar murni. ${KORELASI} Budget adalah niat yang diucapkan calon penyewa, bukan harga yang benar-benar mereka bayar.`} />
    </>
  );
}
