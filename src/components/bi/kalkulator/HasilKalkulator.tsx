'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceDot, ReferenceLine, XAxis, YAxis } from 'recharts';
import { AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/bi/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/bi/ui/table';
import { bulan, persen, rp, rpRingkas } from '@/lib/bi/kalkulator/format';
import { cn } from '@/lib/utils';
import type { HasilHitung } from '@/lib/bi/kalkulator/tipe';

const WARNA = ['rgb(var(--chart-1))', 'rgb(var(--chart-2))', 'rgb(var(--chart-3))', 'rgb(var(--chart-4))', 'rgb(var(--chart-5))'];
const teksBep = (h: HasilHitung) => (h.bep === null ? 'Tidak tercapai' : `${h.bep} kamar`);
const cfgRupiah = (label: string, warna: string): ChartConfig => ({ v: { label, color: warna, format: (n) => rp(n) } });

/** Bilah ringkas melayang, tampil hanya saat deretan KPI tidak terlihat (mis. di HP saat menggeser input). */
export function RingkasHasil({ h }: { h: HasilHitung }) {
  const [tampil, setTampil] = useState(false);
  const [wadah, setWadah] = useState<Element | null>(null);

  useEffect(() => {
    setWadah(document.querySelector('[data-bi]'));
    const target = document.querySelector('[data-kpi-kalkulator]');
    if (!target) return;
    const io = new IntersectionObserver(([e]) => setTampil(!e.isIntersecting));
    io.observe(target);
    return () => io.disconnect();
  }, []);

  if (!wadah || !tampil) return null;
  return createPortal(
    <div role="status" className="fixed bottom-3 left-1/2 z-40 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap justify-center gap-x-5 gap-y-1 rounded-full border bg-popover/95 px-5 py-2.5 text-xs shadow-lg backdrop-blur">
      <span className="text-muted-foreground">Laba/bln <b className={cn('tabular ml-1 text-sm text-foreground', h.labaBersih < 0 && 'text-destructive')}>{rpRingkas(h.labaBersih)}</b></span>
      <span className="text-muted-foreground">BEP <b className="tabular ml-1 text-sm text-foreground">{teksBep(h)}</b></span>
      <span className="text-muted-foreground">OER <b className="tabular ml-1 text-sm text-foreground">{persen(h.oer)}</b></span>
    </div>,
    wadah
  );
}

export function KartuKpi({ h }: { h: HasilHitung }) {
  const kartu: { label: string; nilai: string; sub?: string; negatif?: boolean }[] = [
    { label: 'Pendapatan /bln', nilai: rpRingkas(h.pendapatan), sub: `Okupansi ${persen(h.okupansi)}` },
    { label: 'Laba Bersih /bln', nilai: rpRingkas(h.labaBersih), sub: `${rpRingkas(h.labaBersih * 12)} /thn`, negatif: h.labaBersih < 0 },
    { label: 'OPEX /bln', nilai: rpRingkas(h.opex), sub: 'Tanpa penyusutan' },
    { label: 'OER', nilai: persen(h.oer), sub: 'OPEX ÷ pendapatan' },
    { label: 'BEP', nilai: teksBep(h), sub: h.bepOkupansi === null ? undefined : `Okupansi ${persen(h.bepOkupansi)}` },
    { label: 'Margin of Safety', nilai: persen(h.marginOfSafety), sub: 'Jarak aman dari BEP' },
    { label: 'ROI /thn', nilai: persen(h.roiTahunan), sub: h.roiTahunan === null ? 'Isi modal awal' : 'Laba setahun ÷ modal' },
    { label: 'Payback Usaha', nilai: h.paybackUsaha === null ? '—' : bulan(h.paybackUsaha), sub: 'Modal ÷ laba bulanan' },
    { label: 'CAC', nilai: rp(h.cac), sub: h.cacPayback === null ? undefined : `Balik dalam ${h.cacPayback.toLocaleString('id-ID', { maximumFractionDigits: 2 })} bln sewa` }
  ];
  return (
    <section data-kpi-kalkulator="" aria-label="Ringkasan hasil" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {kartu.map((k) => (
        <Card key={k.label}>
          <CardContent className="flex flex-col gap-1 p-4">
            <span className="text-xs font-medium text-muted-foreground">{k.label}</span>
            <span className={cn('tabular text-xl font-semibold tracking-tight', k.negatif && 'text-destructive')}>{k.nilai}</span>
            <span className="min-h-4 text-xs text-muted-foreground">{k.sub}</span>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

function Donat({ judul, tengah, data }: { judul: string; tengah: string; data: { t: string; value: number }[] }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <Card className="flex flex-col">
      <CardHeader><CardTitle>{judul}</CardTitle></CardHeader>
      <CardContent className="flex flex-1 flex-col items-center gap-3">
        {data.length === 0 ? <p className="py-10 text-xs text-muted-foreground">Belum ada data.</p> : (
          <>
            <div className="relative h-40 w-40">
              <ChartContainer config={cfgRupiah(judul, WARNA[0])} className="h-40">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Pie data={data} dataKey="value" nameKey="t" innerRadius={48} outerRadius={72} paddingAngle={2} stroke="none">
                    {data.map((d, i) => <Cell key={d.t} fill={WARNA[i % WARNA.length]} />)}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] text-muted-foreground">{tengah}</span>
                <span className="tabular text-sm font-semibold">{rpRingkas(total)}</span>
              </div>
            </div>
            <ul className="grid w-full gap-1 text-xs">
              {data.map((d, i) => (
                <li key={d.t} className="flex items-center gap-2">
                  <span className="size-2 shrink-0 rounded-sm" style={{ background: WARNA[i % WARNA.length] }} />
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{d.t}</span>
                  <span className="tabular">{rpRingkas(d.value)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function GrafikHasil({ h, upgradeAktif }: { h: HasilHitung; upgradeAktif: boolean }) {
  const biaya = [
    { t: 'Biaya variabel', value: h.biayaVariabel },
    { t: 'Biaya tetap tunai', value: Math.max(0, h.biayaTetap - h.penyusutan) },
    { t: 'Penyusutan', value: h.penyusutan },
    ...(h.pajak > 0 ? [{ t: 'Pajak', value: h.pajak }] : [])
  ].filter((s) => s.value > 0);
  const pendapatanTipe = h.perTipe.filter((t) => t.pendapatan > 0).map((t, i) => ({ t: t.nama || `Tipe ${i + 1}`, value: t.pendapatan }));
  const cm = h.perTipe.map((t, i) => ({ tipe: t.nama || `Tipe ${i + 1}`, v: Math.max(0, Math.round(t.cm)) }));
  const sens = h.sensitivitas.map((s) => ({ okupansi: s.okupansi, v: s.laba }));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Laba bersih terhadap okupansi</CardTitle>
          <CardDescription>
            {h.bepOkupansi === null ? 'Titik impas tidak tercapai.' : `Titik impas di okupansi ${persen(h.bepOkupansi)}.`} Saat ini {persen(h.okupansi)}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={cfgRupiah('Laba bersih /bln', WARNA[0])}>
            <AreaChart data={sens} margin={{ left: 0, right: 8, top: 8 }}>
              <defs>
                <linearGradient id="gSens" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-v)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--color-v)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis type="number" dataKey="okupansi" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(n: number) => `${n}%`} tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={rpRingkas} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => `Okupansi ${l}%`} />} />
              <ReferenceLine y={0} stroke="rgb(var(--muted-foreground))" strokeOpacity={0.6} />
              {h.bepOkupansi !== null && h.bepOkupansi <= 1 && (
                <ReferenceLine x={h.bepOkupansi * 100} stroke="rgb(var(--accent))" strokeDasharray="5 4" label={{ value: `BEP ${persen(h.bepOkupansi)}`, position: 'insideTopRight', fill: 'rgb(var(--accent))', fontSize: 11 }} />
              )}
              <Area dataKey="v" type="monotone" stroke="var(--color-v)" strokeWidth={2} fill="url(#gSens)" />
              {h.okupansi !== null && <ReferenceDot x={h.okupansi * 100} y={h.labaBersih} r={5} fill="rgb(var(--background))" stroke="var(--color-v)" strokeWidth={2.5} ifOverflow="extendDomain" />}
            </AreaChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Donat judul="Komposisi biaya /bln" tengah="Total biaya" data={biaya} />
        <Donat judul="Pendapatan per tipe" tengah="Pendapatan" data={pendapatanTipe} />
      </div>

      {cm.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Contribution margin per kamar</CardTitle><CardDescription>Harga dikurangi biaya variabel.</CardDescription></CardHeader>
          <CardContent>
            <ChartContainer config={cfgRupiah('CM per kamar', WARNA[1])} className="h-52">
              <BarChart data={cm} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="tipe" tickLine={false} axisLine={false} tickMargin={8} />
                <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={rpRingkas} />
                <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'rgb(var(--muted) / 0.5)' }} />
                <Bar dataKey="v" fill="var(--color-v)" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}

      <Card className={cn(!upgradeAktif && 'opacity-80')}>
        <CardHeader><CardTitle>Skenario upgrade {upgradeAktif ? '(aktif, ikut dihitung)' : '(nonaktif)'}</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[['Tambahan laba', `${rp(h.upgrade.deltaLaba)} /bln`], ['Payback', bulan(h.upgrade.payback)], ['ROI', `${persen(h.upgrade.roiTahunan)} /thn`]].map(([t, v]) => (
              <div key={t}><dt className="text-xs text-muted-foreground">{t}</dt><dd className="tabular mt-0.5 text-base font-semibold">{v}</dd></div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

export function PeringatanHasil({ h }: { h: HasilHitung }) {
  if (h.peringatan.length === 0) return null;
  return (
    <ul role="status" className="flex flex-col gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-xs">
      {h.peringatan.map((p) => (
        <li key={p} className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0 text-accent" aria-hidden /> {p}</li>
      ))}
    </ul>
  );
}

export function TabelTipe({ h }: { h: HasilHitung }) {
  return (
    <Card>
      <CardHeader><CardTitle>Rincian per tipe kamar (per bulan)</CardTitle></CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              {['Tipe', 'Terisi', 'Pendapatan', 'Listrik/kamar', 'Variabel/kamar', 'Tetap/kamar', 'CM/kamar', 'CM ratio', 'Laba/kamar*'].map((t, i) => <TableHead key={t} className={i ? 'text-right' : ''}>{t}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {h.perTipe.length === 0 ? (
              <TableRow><TableCell colSpan={9} className="py-6 text-center text-muted-foreground">Belum ada tipe kamar.</TableCell></TableRow>
            ) : (
              h.perTipe.map((t, i) => (
                <TableRow key={i} className="tabular">
                  <TableCell className="font-sans font-medium">{t.nama || `Tipe ${i + 1}`}</TableCell>
                  <TableCell className="text-right">{t.kamarTerisi}/{t.jumlahKamar}</TableCell>
                  <TableCell className="text-right">{rp(t.pendapatan)}</TableCell>
                  <TableCell className="text-right">{rp(t.listrikPerKamar)}</TableCell>
                  <TableCell className="text-right">{rp(t.variabelPerKamar)}</TableCell>
                  <TableCell className="text-right">{rp(t.tetapPerKamar)}</TableCell>
                  <TableCell className="text-right">{rp(t.cm)}</TableCell>
                  <TableCell className="text-right">{persen(t.cmRatio)}</TableCell>
                  <TableCell className={cn('text-right', t.labaPerKamar !== null && t.labaPerKamar < 0 && 'text-destructive')}>{rp(t.labaPerKamar)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <p className="mt-3 text-xs text-muted-foreground">* Laba per kamar bila terisi, setelah biaya bersama dibagi rata ke semua kamar.</p>
        <p className="mt-1 text-xs text-muted-foreground">Biaya tetap {rp(h.biayaTetap)} · biaya variabel {rp(h.biayaVariabel)} · BEP pendapatan {rp(h.bepPendapatan)} · WACM {rp(h.wacm)}</p>
      </CardContent>
    </Card>
  );
}
