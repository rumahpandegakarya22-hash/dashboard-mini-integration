'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/bi/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/bi/ui/card';
import { Input } from '@/components/bi/ui/input';
import { Label } from '@/components/bi/ui/label';
import { JENIS_PERISTIWA } from '@/lib/bi/evaluasi/peristiwa';
import { cn } from '@/lib/utils';

type Peristiwa = { id: number; tanggal: string; jenis: string; catatan: string };

/** Catat renovasi, promosi, dll. supaya periode itu tidak ikut dihitung sebagai bukti elastisitas. */
export default function FormPeristiwa({ lokasi, daftar }: { lokasi: string; daftar: Peristiwa[] }) {
  const router = useRouter();
  const [tanggal, setTanggal] = useState('');
  const [jenis, setJenis] = useState<string>('renovasi');
  const [catatan, setCatatan] = useState('');
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);

  async function kirim(url: string, init: RequestInit, ok: string) {
    setSibuk(true); setPesan(null);
    try {
      const res = await fetch(url, init);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Gagal (${res.status})`);
      setPesan({ ok: true, teks: ok }); router.refresh();
    } catch (e) { setPesan({ ok: false, teks: (e as Error).message }); } finally { setSibuk(false); }
  }

  return (
    <Card className="kalk-form">
      <CardHeader><CardTitle>Catatan peristiwa harga</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1.5"><Label asChild><span>Tanggal</span></Label><Input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} /></label>
          <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1.5"><Label asChild><span>Jenis</span></Label>
            <select value={jenis} onChange={(e) => setJenis(e.target.value)}>{JENIS_PERISTIWA.map((j) => <option key={j}>{j}</option>)}</select></label>
          <label className="flex min-w-0 flex-[2] basis-56 flex-col gap-1.5"><Label asChild><span>Catatan</span></Label><Input type="text" maxLength={300} value={catatan} onChange={(e) => setCatatan(e.target.value)} /></label>
          <Button type="button" disabled={sibuk}
            onClick={() => kirim('/api/bi/peristiwa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lokasi, tanggal, jenis, catatan }) }, 'Peristiwa tercatat.').then(() => setCatatan(''))}>
            <Plus aria-hidden /> Tambah peristiwa
          </Button>
        </div>
        <p role="status" className={cn('min-h-4 text-xs', pesan?.ok ? 'text-success' : 'text-destructive')}>{pesan?.teks ?? ' '}</p>
        {daftar.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada peristiwa.</p> : (
          <ul className="divide-y rounded-lg border">
            {daftar.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
                <span className="tabular text-muted-foreground">{p.tanggal}</span><strong className="font-medium">{p.jenis}</strong><span className="min-w-0 flex-1 text-muted-foreground">{p.catatan}</span>
                <Button type="button" variant="ghost" size="icon" disabled={sibuk} onClick={() => kirim(`/api/bi/peristiwa?id=${p.id}`, { method: 'DELETE' }, 'Peristiwa dihapus.')} aria-label={`Hapus peristiwa ${p.tanggal}`}><Trash2 aria-hidden /></Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
