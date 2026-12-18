'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save, CopyPlus, Trash2 } from 'lucide-react';
import { hitung, normalisasi } from '@/lib/bi/kalkulator/hitung';
import { SKENARIO_DEFAULT } from '@/lib/bi/kalkulator/default';
import type { SkenarioInput } from '@/lib/bi/kalkulator/tipe';
import PanelInput from './PanelInput';
import { GrafikHasil, KartuKpi, PeringatanHasil, RingkasHasil, TabelTipe } from './HasilKalkulator';
import { Badge } from '@/components/bi/ui/badge';
import { Button } from '@/components/bi/ui/button';
import { Card, CardContent } from '@/components/bi/ui/card';
import { Input } from '@/components/bi/ui/input';
import { Label } from '@/components/bi/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/bi/ui/select';
import { cn } from '@/lib/utils';

interface Skenario {
  id: number;
  nama: string;
  data: SkenarioInput;
  diubah_pada: string;
}
type Pesan = { ok: boolean; teks: string } | null;

const API = '/api/bi/kalkulator';
const BARU = 'baru';
const jejak = (nama: string, data: SkenarioInput) => JSON.stringify([nama, normalisasi(data)]);

async function panggil(method: 'GET' | 'POST' | 'PUT', body?: unknown): Promise<any> {
  const res = await fetch(API, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store'
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `Gagal (${res.status})`);
  return j;
}

export default function KalkulatorBisnis() {
  const [input, setInput] = useState<SkenarioInput>(() => structuredClone(SKENARIO_DEFAULT));
  const [nama, setNama] = useState('Skenario baru');
  const [aktifId, setAktifId] = useState<number | null>(null);
  const [daftar, setDaftar] = useState<Skenario[]>([]);
  const [tersimpan, setTersimpan] = useState(() => jejak('Skenario baru', SKENARIO_DEFAULT));
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<Pesan>(null);

  const h = useMemo(() => hitung(input), [input]);
  const berubah = jejak(nama, input) !== tersimpan;

  const ubah = useCallback((f: (d: SkenarioInput) => void) => {
    setInput((prev) => {
      const d = structuredClone(prev);
      f(d);
      return d;
    });
  }, []);

  const muatDaftar = useCallback(async () => {
    try {
      const j = await panggil('GET');
      setDaftar(j.skenario as Skenario[]);
    } catch (e) {
      setPesan({ ok: false, teks: `Daftar skenario tidak bisa dimuat: ${(e as Error).message}` });
    }
  }, []);

  useEffect(() => {
    void muatDaftar();
  }, [muatDaftar]);

  useEffect(() => {
    if (!berubah) return;
    const tahan = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', tahan);
    return () => window.removeEventListener('beforeunload', tahan);
  }, [berubah]);

  const terapkan = (n: string, data: SkenarioInput, id: number | null) => {
    setNama(n);
    setInput(structuredClone(data));
    setAktifId(id);
    setTersimpan(jejak(n, data));
  };

  const pilih = (v: string) => {
    if (berubah && !window.confirm('Perubahan belum disimpan akan hilang. Lanjutkan?')) return;
    setPesan(null);
    const s = daftar.find((x) => String(x.id) === v);
    if (s) terapkan(s.nama, s.data, s.id);
    else terapkan('Skenario baru', SKENARIO_DEFAULT, null);
  };

  const simpan = async (sebagaiBaru: boolean) => {
    const n = nama.trim() || 'Skenario baru';
    const data = normalisasi(input);
    setSibuk(true);
    setPesan(null);
    try {
      if (aktifId !== null && !sebagaiBaru) {
        await panggil('PUT', { id: aktifId, nama: n, data });
        terapkan(n, data, aktifId);
      } else {
        const namaBaru = sebagaiBaru && aktifId !== null && n === nama.trim() ? `${n} (salinan)`.slice(0, 80) : n;
        const j = await panggil('POST', { nama: namaBaru, data });
        terapkan(namaBaru, data, Number(j.id));
      }
      setPesan({ ok: true, teks: 'Skenario tersimpan.' });
      await muatDaftar();
    } catch (e) {
      setPesan({ ok: false, teks: (e as Error).message });
    } finally {
      setSibuk(false);
    }
  };

  const hapus = async () => {
    if (aktifId === null || !window.confirm(`Hapus skenario "${nama}"?`)) return;
    setSibuk(true);
    setPesan(null);
    try {
      await panggil('PUT', { id: aktifId, hapus: true });
      terapkan('Skenario baru', SKENARIO_DEFAULT, null);
      setPesan({ ok: true, teks: 'Skenario dihapus.' });
      await muatDaftar();
    } catch (e) {
      setPesan({ ok: false, teks: (e as Error).message });
    } finally {
      setSibuk(false);
    }
  };

  const reset = () => {
    if (!window.confirm('Kembalikan semua input ke nilai bawaan?')) return;
    setInput(structuredClone(SKENARIO_DEFAULT));
  };

  return (
    <div className="kalk flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col gap-4 p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label>Skenario</Label>
              <Select value={aktifId === null ? BARU : String(aktifId)} onValueChange={(v) => pilih(v === BARU ? '' : v)} disabled={sibuk}>
                <SelectTrigger aria-label="Skenario"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={BARU}>— Skenario baru —</SelectItem>
                  {daftar.map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.nama}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="kalk-nama">Nama</Label>
              <Input id="kalk-nama" type="text" maxLength={80} value={nama} onChange={(e) => setNama(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {berubah && <Badge variant="warning" className="mr-auto">Belum disimpan</Badge>}
            <p role="status" className={cn('mr-auto text-xs', pesan?.ok ? 'text-success' : 'text-destructive', berubah && 'hidden')}>{pesan?.teks}</p>
            <Button type="button" size="sm" disabled={sibuk} onClick={() => simpan(false)}><Save aria-hidden /> Simpan</Button>
            <Button type="button" size="sm" variant="outline" disabled={sibuk} onClick={() => simpan(true)}><CopyPlus aria-hidden /> Simpan sebagai baru</Button>
            <Button type="button" size="sm" variant="outline" disabled={sibuk} onClick={reset}><RotateCcw aria-hidden /> Nilai bawaan</Button>
            {aktifId !== null && <Button type="button" size="sm" variant="destructive" disabled={sibuk} onClick={hapus}><Trash2 aria-hidden /> Hapus</Button>}
          </div>
          {berubah && pesan && <p role="status" className={cn('text-xs', pesan.ok ? 'text-success' : 'text-destructive')}>{pesan.teks}</p>}
        </CardContent>
      </Card>

      <RingkasHasil h={h} />
      <KartuKpi h={h} />
      <PeringatanHasil h={h} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <PanelInput input={input} ubah={ubah} h={h} />
        <div className="min-w-0 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto xl:pr-1">
          <GrafikHasil h={h} upgradeAktif={input.upgrade.aktif} />
        </div>
      </div>
      <TabelTipe h={h} />
    </div>
  );
}
