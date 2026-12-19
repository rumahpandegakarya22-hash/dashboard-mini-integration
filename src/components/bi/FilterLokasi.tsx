'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { MapPin } from 'lucide-react';
import type { Lokasi } from '@/lib/bi/lokasi';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/bi/ui/select';

const SEMUA = 'semua';

export default function FilterLokasi({ daftar, aktif }: { daftar: Lokasi[]; aktif: string }) {
  const router = useRouter();
  const path = usePathname();
  const q = useSearchParams();

  function pilih(id: string) {
    const p = new URLSearchParams(q.toString());
    if (id !== SEMUA) p.set('lokasi', id);
    else p.delete('lokasi');
    router.push(`${path}${p.size ? `?${p}` : ''}`);
  }

  const label = (l: Lokasi) => (/rencana/i.test(l.nama) || l.status !== 'rencana' ? l.nama : `${l.nama} (rencana)`);
  return (
    <Select value={aktif || SEMUA} onValueChange={pilih}>
      <SelectTrigger aria-label="Pilih lokasi" className="w-full sm:w-72">
        <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-left"><SelectValue /></span>
      </SelectTrigger>
      <SelectContent>
        {daftar.map((l) => <SelectItem key={l.locationId} value={l.locationId}>{label(l)}</SelectItem>)}
        <SelectItem value={SEMUA}>Gabungan</SelectItem>
      </SelectContent>
    </Select>
  );
}
