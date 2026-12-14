'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import type { Akun } from '@/lib/akuntansi/akun';
import type { TransaksiBuku } from '@/lib/akuntansi/buku';
import { hariIniIso } from '@/lib/format-tanggal';
import DaftarTransaksi from './DaftarTransaksi';
import FormTransaksi, { type IsiAwal } from './FormTransaksi';

export async function minta<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || 'Gagal memuat.'), { kode: json.kode as string | undefined });
  return json as T;
}

export default function KeuanganPanel({ owner }: { owner: boolean }) {
  const [bulan, setBulan] = useState(() => hariIniIso().slice(0, 7));
  const [data, setData] = useState<{ transaksi: TransaksiBuku[]; akun: Akun[] } | null>(null);
  const [galat, setGalat] = useState('');
  const [ulang, setUlang] = useState<IsiAwal | null>(null);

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
      <FormTransaksi key={ulang?.kunci ?? 'baru'} akun={data.akun} owner={owner} isiAwal={ulang} onTersimpan={muat} />
      <div className="field">
        <label htmlFor="keu-bulan">Bulan</label>
        <input id="keu-bulan" type="month" value={bulan} onChange={(e) => e.target.value && setBulan(e.target.value)} />
      </div>
      <DaftarTransaksi
        transaksi={data.transaksi}
        akun={data.akun}
        onBatal={async (isi) => { setUlang(isi); await muat(); window.scrollTo({ top: 0 }); }}
      />
    </div>
  );
}
