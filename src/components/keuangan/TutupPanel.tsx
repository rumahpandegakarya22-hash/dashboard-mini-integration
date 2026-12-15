'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Akun } from '@/lib/akuntansi/akun';
import { rupiah } from '@/lib/akuntansi/jenis';
import { minta } from './KeuanganPanel';
import Lampiran from './Lampiran';

interface Data {
  akunKas: { kode: number; nama: string; saldoBuku: number; saldoNyata: number | null }[];
  piutang: number; utang: number; penghalang: string[]; terkunci: boolean; bolehBuka: boolean; akhir: string;
}

const URL_API = '/api/ops/keuangan/tutup';
const angka = (s: string) => Number(s.replace(/\D/g, '') || 0);
const berpemisah = (s: string) => (s.replace(/\D/g, '') ? angka(s).toLocaleString('id-ID') : '');
const barisKosong = () => ({ akun: '', debit: '', kredit: '' });

type Kirim = (isi: object) => Promise<boolean>;

function Kas({ a, periode, terkunci, kirim }: { a: Data['akunKas'][number]; periode: string; terkunci: boolean; kirim: Kirim }) {
  const [nyata, setNyata] = useState(a.saldoNyata == null ? '' : a.saldoNyata.toLocaleString('id-ID'));
  const selisih = a.saldoNyata == null ? null : a.saldoNyata - a.saldoBuku;
  return (
    <fieldset className="card form-col" aria-label={a.nama}>
      <p><strong>{a.nama}</strong> — saldo buku {rupiah(a.saldoBuku)}</p>
      {selisih != null && <p className={selisih ? undefined : 'muted'}>{selisih ? `Selisih ${rupiah(selisih)}` : 'Cocok'}</p>}
      {!terkunci && (
        <>
          <label className="field">
            <span>Saldo di rekening atau kas</span>
            <input inputMode="numeric" value={nyata} onChange={(e) => setNyata(berpemisah(e.target.value))} />
          </label>
          <button type="button" className="btn secondary" style={{ alignSelf: 'flex-start' }} disabled={!nyata}
            onClick={() => void kirim({ aksi: 'rekonsiliasi', periode, akun: a.kode, saldoNyata: angka(nyata) })}>
            Simpan saldo
          </button>
        </>
      )}
    </fieldset>
  );
}

function Penyesuaian({ akun, tanggal, kirim }: { akun: Akun[]; tanggal: string; kirim: Kirim }) {
  const [id, setId] = useState(() => crypto.randomUUID());
  const [baris, setBaris] = useState(() => [barisKosong(), barisKosong()]);
  const [alasan, setAlasan] = useState('');
  const [lampiranId, setLampiranId] = useState('');
  const debit = baris.reduce((n, b) => n + angka(b.debit), 0);
  const kredit = baris.reduce((n, b) => n + angka(b.kredit), 0);
  const siap = debit > 0 && debit === kredit && baris.every((b) => b.akun && (angka(b.debit) > 0) !== (angka(b.kredit) > 0)) && alasan.trim() && lampiranId;
  const ubah = (i: number, u: object) => setBaris((s) => s.map((b, n) => (n === i ? { ...b, ...u } : b)));
  // Akun yang saldonya dipegang rincian tagihan dan stok tidak ditawarkan.
  const pilihan = akun.filter((a) => a.aktif && ![1003, 2004, 2005, 2009].includes(a.kode) && a.indukKode !== 1004 && a.indukKode !== 1503);

  return (
    <form className="card form-col" onSubmit={(e) => {
      e.preventDefault();
      void kirim({ aksi: 'penyesuaian', id, tanggal, alasan, lampiranId, baris: baris.map((b) => ({ akun: Number(b.akun), debit: angka(b.debit), kredit: angka(b.kredit) })) })
        .then((ok) => { if (ok) { setId(crypto.randomUUID()); setBaris([barisKosong(), barisKosong()]); setAlasan(''); setLampiranId(''); } });
    }}>
      {baris.map((b, i) => (
        <div key={i} className="form-col">
          <label className="field">
            <span>Akun baris {i + 1}</span>
            <select value={b.akun} onChange={(e) => ubah(i, { akun: e.target.value })}>
              <option value="">Pilih…</option>
              {pilihan.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Debit baris {i + 1}</span>
            <input inputMode="numeric" value={b.debit} onChange={(e) => ubah(i, { debit: berpemisah(e.target.value) })} />
          </label>
          <label className="field">
            <span>Kredit baris {i + 1}</span>
            <input inputMode="numeric" value={b.kredit} onChange={(e) => ubah(i, { kredit: berpemisah(e.target.value) })} />
          </label>
        </div>
      ))}
      <button type="button" className="btn secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setBaris((s) => [...s, barisKosong()])}>Tambah baris</button>
      <label className="field">
        <span>Alasan</span>
        <input value={alasan} maxLength={300} onChange={(e) => setAlasan(e.target.value)} />
      </label>
      <Lampiran id="sesuai-lampiran" value={lampiranId} onChange={setLampiranId} />
      {debit !== kredit && <p role="alert">Debit {rupiah(debit)} belum sama dengan kredit {rupiah(kredit)}.</p>}
      <button type="submit" className="btn" style={{ alignSelf: 'flex-start' }} disabled={!siap}>Simpan penyesuaian</button>
    </form>
  );
}

export default function TutupPanel({ periode, akun, onBerubah }: { periode: string; akun: Akun[]; onBerubah: () => unknown }) {
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState('');
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    try {
      setData(await minta(`${URL_API}?periode=${periode}`));
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat.');
    }
  }, [periode]);
  useEffect(() => { setData(null); setGalat(''); void muat(); }, [muat]);

  const kirim: Kirim = async (isi) => {
    if (sibuk) return false;
    setSibuk(true); setGalat('');
    try {
      await minta(URL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) });
      await muat();
      await onBerubah();
      return true;
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal menyimpan.');
      return false;
    } finally {
      setSibuk(false);
    }
  };

  if (!data) return galat ? <div className="banner error" role="alert"><span>{galat}</span></div> : <p className="muted">Memuat…</p>;
  const judul = { fontSize: '1rem', fontWeight: 600 };

  return (
    <div className="form-col" style={{ gap: 20 }}>
      {galat && <div className="banner error" role="alert"><span>{galat}</span></div>}
      <section className="form-col">
        <h2 style={judul}>1. Cocokkan kas dan bank</h2>
        <p className="muted">Piutang {rupiah(data.piutang)} · Utang usaha {rupiah(data.utang)}</p>
        {data.akunKas.map((a) => <Kas key={`${periode}-${a.kode}`} a={a} periode={periode} terkunci={data.terkunci} kirim={kirim} />)}
      </section>
      {!data.terkunci && (
        <section className="form-col">
          <h2 style={judul}>2. Penyesuaian (bila perlu)</h2>
          <Penyesuaian key={periode} akun={akun} tanggal={data.akhir} kirim={kirim} />
        </section>
      )}
      <section className="form-col">
        <h2 style={judul}>3. Kunci periode {periode}</h2>
        {data.terkunci ? (
          <>
            <p role="status">Periode ini terkunci.</p>
            {data.bolehBuka && (
              <button type="button" className="btn secondary" style={{ alignSelf: 'flex-start' }} disabled={sibuk}
                onClick={() => { const alasan = window.prompt('Alasan membuka kunci?')?.trim(); if (alasan) void kirim({ aksi: 'buka', periode, alasan }); }}>
                Buka kunci
              </button>
            )}
          </>
        ) : (
          <>
            {data.penghalang.length > 0 && <ul>{data.penghalang.map((p) => <li key={p}>{p}</li>)}</ul>}
            <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} disabled={sibuk || data.penghalang.length > 0}
              onClick={() => { if (window.confirm(`Kunci ${periode}? Transaksi baru di bulan ini akan ditolak.`)) void kirim({ aksi: 'kunci', periode }); }}>
              Kunci periode
            </button>
          </>
        )}
      </section>
    </div>
  );
}
