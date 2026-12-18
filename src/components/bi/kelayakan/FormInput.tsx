'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/bi/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { Input } from '@/components/bi/ui/input';
import { Label } from '@/components/bi/ui/label';
import type { InputKelayakan, NamaSkenario } from '@/lib/bi/kelayakan/tipe';
import type { SpekVariabel } from '@/lib/bi/kelayakan/monte-carlo';

type Ubah = (f: (i: InputKelayakan) => void) => void;

function Angka({ label, value, onChange, step = 1, min }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number }) {
  return (
    <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1.5">
      <Label asChild><span>{label}</span></Label>
      <Input type="number" inputMode="decimal" step={step} min={min} value={Number.isFinite(value) ? value : 0} onChange={(e) => onChange(Number(e.target.value) || 0)} />
    </label>
  );
}
function Teks({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex min-w-0 flex-[2] basis-44 flex-col gap-1.5">
      <Label asChild><span>{label}</span></Label>
      <Input type="text" maxLength={80} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const baris = 'flex flex-wrap items-end gap-3';
const MAKS = 50;

function Daftar<T>({ judul, items, kosong, tambah, hapus, render }: { judul: string; items: T[]; kosong: T; tambah: (x: T) => void; hapus: (i: number) => void; render: (x: T, i: number) => React.ReactNode }) {
  return (
    <Card>
      <CardHeader><CardTitle>{judul}</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3">
        {items.length === 0 && <p className="text-xs text-muted-foreground">Belum ada baris.</p>}
        {items.map((x, i) => (
          <div key={i} className={`${baris} rounded-lg border bg-muted/30 p-3`}>
            {render(x, i)}
            <Button type="button" variant="outline" size="icon" onClick={() => hapus(i)} aria-label={`Hapus ${judul} ${i + 1}`}><Trash2 aria-hidden /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="self-start" disabled={items.length >= MAKS} onClick={() => tambah(structuredClone(kosong))}><Plus aria-hidden /> Tambah</Button>
      </CardContent>
    </Card>
  );
}

export default function FormInput({ input, ubah, spek, setSpek }: { input: InputKelayakan; ubah: Ubah; spek: SpekVariabel[]; setSpek: (s: SpekVariabel[]) => void }) {
  const NAMA_SK: NamaSkenario[] = ['optimistis', 'dasar', 'pesimistis'];
  return (
    <div className="kalk-form flex flex-col gap-4">
      <Card>
        <CardHeader><CardTitle>Asumsi umum</CardTitle><CardDescription>Diskonto 12% hanya angka awal: ganti sesuai biaya modal Anda.</CardDescription></CardHeader>
        <CardContent className={baris}>
          <Angka label="Horizon (bulan)" value={input.horizonBulan} min={1} onChange={(v) => ubah((i) => { i.horizonBulan = v; })} />
          <Angka label="Diskonto tahunan (%)" value={input.diskontoTahunanPct} step={0.5} onChange={(v) => ubah((i) => { i.diskontoTahunanPct = v; })} />
          <Angka label="Pajak (% dari laba positif)" value={input.pajakPersen} step={0.5} onChange={(v) => ubah((i) => { i.pajakPersen = v; })} />
          <Angka label="Nilai residu (Rp)" value={input.nilaiResidu} onChange={(v) => ubah((i) => { i.nilaiResidu = v; })} />
        </CardContent>
      </Card>

      <Daftar judul="Modal awal" items={input.modal} kosong={{ nama: '', nominal: 0, bulan: 0 }}
        tambah={(x) => ubah((i) => { i.modal.push(x); })} hapus={(k) => ubah((i) => { i.modal.splice(k, 1); })}
        render={(x, k) => (<>
          <Teks label="Nama" value={x.nama} onChange={(v) => ubah((i) => { i.modal[k].nama = v; })} />
          <Angka label="Nominal (Rp)" value={x.nominal} onChange={(v) => ubah((i) => { i.modal[k].nominal = v; })} />
          <Angka label="Bulan keluar" value={x.bulan} min={0} onChange={(v) => ubah((i) => { i.modal[k].bulan = v; })} />
        </>)} />

      <Daftar judul="Pendapatan" items={input.pendapatan} kosong={{ nama: '', nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, rampUpBulan: 0 }}
        tambah={(x) => ubah((i) => { i.pendapatan.push(x); })} hapus={(k) => ubah((i) => { i.pendapatan.splice(k, 1); })}
        render={(x, k) => (<>
          <Teks label="Nama" value={x.nama} onChange={(v) => ubah((i) => { i.pendapatan[k].nama = v; })} />
          <Angka label="Per bulan (Rp)" value={x.nilaiBulanan} onChange={(v) => ubah((i) => { i.pendapatan[k].nilaiBulanan = v; })} />
          <Angka label="Tumbuh/tahun (%)" value={x.pertumbuhanTahunanPct} step={0.5} onChange={(v) => ubah((i) => { i.pendapatan[k].pertumbuhanTahunanPct = v; })} />
          <Angka label="Mulai bulan" value={x.mulaiBulan} min={0} onChange={(v) => ubah((i) => { i.pendapatan[k].mulaiBulan = v; })} />
          <Angka label="Ramp-up (bulan)" value={x.rampUpBulan} min={0} onChange={(v) => ubah((i) => { i.pendapatan[k].rampUpBulan = v; })} />
        </>)} />

      <Daftar judul="Biaya" items={input.biaya} kosong={{ nama: '', nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, persenPendapatan: 0 }}
        tambah={(x) => ubah((i) => { i.biaya.push(x); })} hapus={(k) => ubah((i) => { i.biaya.splice(k, 1); })}
        render={(x, k) => (<>
          <Teks label="Nama" value={x.nama} onChange={(v) => ubah((i) => { i.biaya[k].nama = v; })} />
          <Angka label="Per bulan (Rp)" value={x.nilaiBulanan} onChange={(v) => ubah((i) => { i.biaya[k].nilaiBulanan = v; })} />
          <Angka label="Tumbuh/tahun (%)" value={x.pertumbuhanTahunanPct} step={0.5} onChange={(v) => ubah((i) => { i.biaya[k].pertumbuhanTahunanPct = v; })} />
          <Angka label="Mulai bulan" value={x.mulaiBulan} min={0} onChange={(v) => ubah((i) => { i.biaya[k].mulaiBulan = v; })} />
          <Angka label="% dari pendapatan" value={x.persenPendapatan} step={0.5} onChange={(v) => ubah((i) => { i.biaya[k].persenPendapatan = v; })} />
        </>)} />

      <Card>
        <CardHeader><CardTitle>Tiga skenario (faktor pengali)</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3">
        {NAMA_SK.map((n) => (
          <div key={n} className={`${baris} rounded-lg border bg-muted/30 p-3`}>
            <strong className="min-w-24 pb-2 text-sm capitalize">{n}</strong>
            <Angka label="Pendapatan ×" step={0.05} value={input.skenario[n].pendapatanX} onChange={(v) => ubah((i) => { i.skenario[n].pendapatanX = v; })} />
            <Angka label="Biaya ×" step={0.05} value={input.skenario[n].biayaX} onChange={(v) => ubah((i) => { i.skenario[n].biayaX = v; })} />
            <Angka label="Modal ×" step={0.05} value={input.skenario[n].modalX} onChange={(v) => ubah((i) => { i.skenario[n].modalX = v; })} />
            <Angka label="Geser mulai (bln)" value={input.skenario[n].geserMulaiBulan} onChange={(v) => ubah((i) => { i.skenario[n].geserMulaiBulan = Math.round(v); })} />
          </div>
        ))}
        </CardContent>
      </Card>

      <Daftar judul="Simulasi Monte Carlo (opsional)" items={spek} kosong={{ variabel: 'pendapatanX', jenis: 'segitiga', min: 0.8, mode: 1, maks: 1.2 } as SpekVariabel}
        tambah={(x) => setSpek([...spek, x].slice(0, 4))} hapus={(k) => setSpek(spek.filter((_, j) => j !== k))}
        render={(x, k) => {
          const set = (p: Partial<SpekVariabel>) => setSpek(spek.map((s, j) => (j === k ? { ...s, ...p } : s)));
          return (<>
            <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1.5"><Label asChild><span>Variabel</span></Label>
              <select value={x.variabel} onChange={(e) => set({ variabel: e.target.value as SpekVariabel['variabel'] })}>
                <option value="pendapatanX">Pendapatan ×</option><option value="biayaX">Biaya ×</option><option value="modalX">Modal ×</option><option value="geserMulaiBulan">Geser mulai (bln)</option>
              </select></label>
            <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1.5"><Label asChild><span>Sebaran</span></Label>
              <select value={x.jenis} onChange={(e) => set({ jenis: e.target.value as SpekVariabel['jenis'] })}><option value="segitiga">Segitiga</option><option value="seragam">Seragam</option></select></label>
            <Angka label="Min" step={0.05} value={x.min} onChange={(v) => set({ min: v })} />
            <Angka label="Paling mungkin" step={0.05} value={x.mode} onChange={(v) => set({ mode: v })} />
            <Angka label="Maks" step={0.05} value={x.maks} onChange={(v) => set({ maks: v })} />
          </>);
        }} />
    </div>
  );
}
