'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import type { Akun } from '@/lib/akuntansi/akun';
import type { TransaksiBuku } from '@/lib/akuntansi/buku';
import { hariIniIso } from '@/lib/format-tanggal';
import FormTransaksi from './FormTransaksi';

export async function minta<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || 'Gagal memuat.'), { kode: json.kode as string | undefined });
  return json as T;
}

export default function KeuanganPanel({ owner }: { owner: boolean }) {
  const [bulan] = useState(() => hariIniIso().slice(0, 7));
  const [data, setData] = useState<{ transaksi: TransaksiBuku[]; akun: Akun[] } | null>(null);
  const [galat, setGalat] = useState('');

  const muat = useCallback(async () => {
    const [y, m] = bulan.split('-').map(Number);
    const akhir = String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0');
    try {
      setData(await minta(`/api/ops/keuangan/transaksi?dari=${bulan}-01&sampai=${bulan}-${akhir}`));
      setGalat('');
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat.');
    }
  }, [bulan]);

  useEffect(() => { void muat(); }, [muat]);

  if (galat) return <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>;
  if (!data) return <p className="muted">Memuat…</p>;

  return (
    <div className="form-col" style={{ gap: 20 }}>
      <FormTransaksi akun={data.akun} owner={owner} onTersimpan={muat} />
    </div>
  );
}
