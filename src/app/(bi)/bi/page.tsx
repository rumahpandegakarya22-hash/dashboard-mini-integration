import { ArrowDownRight, ArrowUpRight, Building2, CircleAlert, Percent, Wallet, Banknote, type LucideIcon } from 'lucide-react';
import { biDb } from '@/lib/bi/db';
import { ambilLokasi, bacaPilihan } from '@/lib/bi/lokasi';
import { ambilBulanan } from '@/lib/bi/ringkasan';
import { statusBasi, terakhirDiperbarui, terakhirBerhasil, langkahBermasalah, BATAS_BASI_HARI } from '@/lib/bi/status';
import { nowWib } from '@/lib/core/validate';
import BiShell from '@/components/bi/BiShell';
import TombolSegarkan from '@/components/bi/TombolSegarkan';
import RingkasanGrafik, { type TitikBulan } from '@/components/bi/RingkasanGrafik';
import { persen, rpPenuh } from '@/components/bi/format';
import { Badge } from '@/components/bi/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/bi/ui/table';
import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { guardBi } from '@/lib/bi/akses';

export const dynamic = 'force-dynamic';

/** Selisih terhadap bulan sebelumnya; null bila salah satu tidak ada atau dasarnya nol. */
const selisih = (now: number | null, lalu: number | null) => (now === null || lalu === null || lalu === 0 ? null : ((now - lalu) / Math.abs(lalu)) * 100);

function Kpi({ label, nilai, delta, ikon: Ikon }: { label: string; nilai: string; delta: number | null; ikon: LucideIcon }) {
  return (
    <Card data-testid="kpi">
      <CardContent className="flex flex-col gap-2 p-5">
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-xs font-medium">{label}</span>
          <Ikon className="size-4" aria-hidden />
        </div>
        <span className="tabular text-2xl font-semibold tracking-tight">{nilai}</span>
        <span className="flex h-5 items-center text-xs">
          {delta === null ? <span className="text-muted-foreground">Belum ada pembanding</span> : (
            <span className={`flex items-center gap-1 font-medium ${delta >= 0 ? 'text-success' : 'text-destructive'}`}>
              {delta >= 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
              {Math.abs(Math.round(delta * 10) / 10).toLocaleString('id-ID')}%
              <span className="font-normal text-muted-foreground">vs bulan lalu</span>
            </span>
          )}
        </span>
      </CardContent>
    </Card>
  );
}

export default async function BiRingkasan({ searchParams }: { searchParams: Promise<{ lokasi?: string }> }) {
  const gate = guardBi(await getAuthState());
  if (gate !== true) redirect(gate);
  const bi = biDb();
  const daftar = await ambilLokasi(bi);
  const pilihan = bacaPilihan((await searchParams).lokasi, daftar);
  const aktif = pilihan.mode === 'satu' ? pilihan.lokasi.locationId : '';
  const rows = await ambilBulanan(bi, pilihan, daftar);
  const terakhir = await terakhirDiperbarui(bi);
  const berhasil = await terakhirBerhasil(bi);
  const masalah = await langkahBermasalah(bi);
  const basi = statusBasi(terakhir, nowWib().slice(0, 10));
  const rencana = pilihan.mode === 'satu' && pilihan.lokasi.status === 'rencana';
  const [terbaru, lalu] = rows;
  const titik: TitikBulan[] = [...rows].reverse().map((r) => ({
    bulan: r.bulan, okupansi: r.okupansiPct, revpar: r.revpar, pendapatan: r.pendapatan, beban: r.bebanOpex, noi: r.noi,
    collection: r.collectionRate, margin: r.pendapatan ? ((r.noi ?? 0) / r.pendapatan) * 100 : null
  }));

  return (
    <BiShell daftar={daftar} aktif={aktif}>
      <div className="flex flex-col gap-4">
        <Card>
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
            <TombolSegarkan />
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">
                {terakhir ? `Terakhir diperbarui ${terakhir.slice(0, 16)} UTC` : berhasil ? `Pembaruan terakhir tidak lengkap; data yang berhasil dimuat terakhir ${berhasil.slice(0, 16)} UTC` : 'Data belum pernah diperbarui'}
              </span>
              {basi.basi && (
                <Badge variant="warning" role="status">
                  {basi.hari === null ? 'Tekan “Segarkan data” untuk memulai.' : `Data sudah ${basi.hari} hari (batas ${BATAS_BASI_HARI} hari).`}
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>

        {masalah.length > 0 && (
          <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{masalah.map((m) => `Langkah ${m.langkah} berhenti: ${m.pesan}`).join(' · ')}</span>
          </div>
        )}

        {rencana ? (
          <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">{pilihan.mode === 'satu' && `${pilihan.lokasi.nama} berstatus rencana: belum ada data operasional.`}</CardContent></Card>
        ) : !terbaru ? (
          <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Belum ada data bulanan. Tekan “Segarkan data”.</CardContent></Card>
        ) : (
          <>
            <h3 className="text-sm font-medium text-muted-foreground">Bulan {terbaru.bulan}</h3>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi label="Okupansi" nilai={persen(terbaru.okupansiPct)} delta={selisih(terbaru.okupansiPct, lalu?.okupansiPct ?? null)} ikon={Building2} />
              <Kpi label="RevPAR" nilai={rpPenuh(terbaru.revpar)} delta={selisih(terbaru.revpar, lalu?.revpar ?? null)} ikon={Percent} />
              <Kpi label="Pendapatan" nilai={rpPenuh(terbaru.pendapatan)} delta={selisih(terbaru.pendapatan, lalu?.pendapatan ?? null)} ikon={Wallet} />
              <Kpi label="NOI" nilai={rpPenuh(terbaru.noi)} delta={selisih(terbaru.noi, lalu?.noi ?? null)} ikon={Banknote} />
            </div>
            <RingkasanGrafik data={titik} />
            <Card>
              <CardHeader><CardTitle>Rincian per bulan</CardTitle><CardDescription>Bulan terbaru di atas.</CardDescription></CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>{['Bulan', 'Okupansi', 'RevPAR', 'Pendapatan', 'Beban', 'NOI', 'Collection'].map((h, i) => <TableHead key={h} className={i ? 'text-right' : ''}>{h}</TableHead>)}</TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.bulan} className="tabular">
                        <TableCell className="font-medium">{r.bulan}</TableCell>
                        <TableCell className="text-right">{persen(r.okupansiPct)}</TableCell>
                        <TableCell className="text-right">{rpPenuh(r.revpar)}</TableCell>
                        <TableCell className="text-right">{rpPenuh(r.pendapatan)}</TableCell>
                        <TableCell className="text-right">{rpPenuh(r.bebanOpex)}</TableCell>
                        <TableCell className="text-right">{rpPenuh(r.noi)}</TableCell>
                        <TableCell className="text-right">{persen(r.collectionRate)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </BiShell>
  );
}
