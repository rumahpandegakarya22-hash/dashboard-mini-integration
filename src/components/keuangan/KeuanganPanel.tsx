'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import type { Akun } from '@/lib/akuntansi/akun';
import type { TransaksiBuku } from '@/lib/akuntansi/buku';
import { hariIniIso } from '@/lib/format-tanggal';
import AkunPanel from './AkunPanel';
import BukuPanel from './BukuPanel';
import DaftarTransaksi from './DaftarTransaksi';
import FormTransaksi, { type DariWo, type IsiAwal } from './FormTransaksi';
import LaporanPanel from './LaporanPanel';
import PembelianPanel from './PembelianPanel';
import TagihanPanel from './TagihanPanel';
import TutupPanel from './TutupPanel';

export async function minta<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || 'Gagal memuat.'), { kode: json.kode as string | undefined });
  return json as T;
}

const TAB = [['transaksi', 'Transaksi'], ['tagihan', 'Tagihan'], ['pembelian', 'Pembelian'], ['buku', 'Buku'], ['tutup', 'Tutup bulan'], ['laporan', 'Laporan'], ['akun', 'Akun']] as const;
type Tab = (typeof TAB)[number][0];

/** `buku` = Owner/Finance; `tagihan` = buku baru aktif. Admin hanya melihat Tagihan. */
export default function KeuanganPanel({ owner, buku, tagihan, dariWo, bukti }: { owner: boolean; buku: boolean; tagihan: boolean; dariWo?: DariWo | null; bukti?: boolean }) {
  const daftarTab = TAB.filter(([k]) => (k === 'tagihan' ? tagihan : k === 'pembelian' || k === 'tutup' || k === 'laporan' ? buku && tagihan : buku));
  const [tab, setTab] = useState<Tab>(buku ? 'transaksi' : 'tagihan');
  const [bulan, setBulan] = useState(() => hariIniIso().slice(0, 7));
  const [data, setData] = useState<{ transaksi: TransaksiBuku[]; akun: Akun[] } | null>(null);
  const [galat, setGalat] = useState('');
  const [ulang, setUlang] = useState<IsiAwal | null>(null);
  // Isian "isi ulang" yang sudah tersimpan tidak boleh muncul lagi saat tab dibuka ulang (bisa tercatat dua kali).
  const terpakai = useRef(false);
  const pindahTab = (k: Tab) => {
    if (terpakai.current) { terpakai.current = false; setUlang(null); }
    setTab(k);
  };

  const [y, m] = bulan.split('-').map(Number);
  const dari = `${bulan}-01`;
  const sampai = `${bulan}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;

  const muat = useCallback(async () => {
    if (!buku) return;
    try {
      setData(await minta(`/api/ops/keuangan/transaksi?dari=${dari}&sampai=${sampai}`));
      setGalat('');
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat.');
    }
  }, [buku, dari, sampai]);

  useEffect(() => { void muat(); }, [muat]);

  if (galat) return <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>;
  if (buku && !data) return <p className="muted">Memuat…</p>;

  const pilihBulan = (
    <div className="field">
      <label htmlFor="keu-bulan">Bulan</label>
      <input id="keu-bulan" type="month" value={bulan} onChange={(e) => e.target.value && setBulan(e.target.value)} />
    </div>
  );

  return (
    <div className="form-col" style={{ gap: 20 }}>
      <div className="pl-tab" role="group" aria-label="Bagian menu keuangan">
        {daftarTab.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => pindahTab(k)}>{label}</button>
        ))}
      </div>

      {tab === 'tagihan' && <TagihanPanel bukti={bukti} />}
      {tab === 'pembelian' && <PembelianPanel onBerubah={muat} />}
      {data && tab === 'transaksi' && (
        <>
          <FormTransaksi key={ulang?.kunci ?? 'baru'} akun={data.akun} owner={owner} isiAwal={ulang} dariWo={dariWo} onTersimpan={muat} onIsiAwalTerpakai={() => { terpakai.current = true; }} />
          {pilihBulan}
          <DaftarTransaksi
            transaksi={data.transaksi}
            akun={data.akun}
            owner={owner}
            onBatal={async (isi) => { terpakai.current = false; setUlang(isi); await muat(); window.scrollTo({ top: 0 }); }}
          />
        </>
      )}
      {data && tab === 'buku' && (
        <>
          {pilihBulan}
          <BukuPanel akun={data.akun} dari={dari} sampai={sampai} />
        </>
      )}
      {data && tab === 'tutup' && (
        <>
          {pilihBulan}
          <TutupPanel periode={bulan} akun={data.akun} onBerubah={muat} />
        </>
      )}
      {data && tab === 'laporan' && (
        <>
          {pilihBulan}
          <LaporanPanel periode={bulan} />
        </>
      )}
      {data && tab === 'akun' && <AkunPanel akun={data.akun} onBerubah={muat} />}
    </div>
  );
}
