'use client';

import { useCallback, useEffect, useState } from 'react';
import { GlassDateField } from '@/components/ui/GlassCalendar';
import { rupiah } from '@/lib/akuntansi/jenis';
import { fmtTanggal, hariIniIso } from '@/lib/format-tanggal';
import type { Nota } from '@/lib/inventory-nota';
import { minta } from './KeuanganPanel';
import Lampiran from './Lampiran';

interface Data {
  aktif: boolean;
  belumLengkap: { notaId: string; tanggal: string; total: number }[];
  belumBernilai: { id: number; nama: string; tanpaHarga: number }[];
  alatBelum: { id: number; nama: string }[];
  aset: { id: number; nama: string }[];
  akunKas: { kode: number; nama: string }[];
  nota: Nota[];
}

const URL_API = '/api/ops/keuangan/pembelian';
const angka = (s: string) => Number(s.replace(/\D/g, '') || 0);
const berpemisah = (s: string) => (angka(s) ? angka(s).toLocaleString('id-ID') : '');

type Kirim = (isi: object) => Promise<boolean>;

function Uang({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input inputMode="numeric" autoComplete="off" value={value} onChange={(e) => onChange(berpemisah(e.target.value))} />
    </label>
  );
}

function Lengkapi({ n, akunKas, kirim }: { n: Data['belumLengkap'][number]; akunKas: Data['akunKas']; kirim: Kirim }) {
  const [sumber, setSumber] = useState('');
  const [tanggal, setTanggal] = useState(hariIniIso);
  const [lampiranId, setLampiranId] = useState('');
  return (
    <fieldset className="card form-col" aria-label={`Nota ${fmtTanggal(n.tanggal)} ${rupiah(n.total)}`}>
      <p><strong>{fmtTanggal(n.tanggal)}</strong> — {rupiah(n.total)}</p>
      <label className="field">
        <span>Sumber dana</span>
        <select value={sumber} onChange={(e) => setSumber(e.target.value)}>
          <option value="">Pilih…</option>
          {akunKas.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
          <option value="belum_dibayar">Belum dibayar (jadi utang)</option>
          <option value="pribadi">Uang pribadi pemilik</option>
        </select>
      </label>
      <div className="field">
        <label htmlFor={`bayar-${n.notaId}`}>Tanggal bayar</label>
        <GlassDateField id={`bayar-${n.notaId}`} value={tanggal} onChange={(v) => setTanggal(v > hariIniIso() ? hariIniIso() : v)} buttonClassName="ou-datefield" />
      </div>
      <Lampiran id={`bukti-${n.notaId}`} value={lampiranId} onChange={setLampiranId} />
      <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} disabled={!sumber || !lampiranId}
        onClick={() => void kirim({ aksi: 'lengkapi', notaId: n.notaId, tanggal, lampiranId, sumber: /^\d+$/.test(sumber) ? Number(sumber) : sumber })}>
        Lengkapi
      </button>
    </fieldset>
  );
}

function NilaiBahan({ b, kirim }: { b: Data['belumBernilai'][number]; kirim: Kirim }) {
  const [harga, setHarga] = useState('');
  return (
    <fieldset className="card form-col" aria-label={b.nama}>
      <p><strong>{b.nama}</strong> — {b.tanpaHarga > 0 ? `${b.tanpaHarga} unit tanpa harga` : 'stok lama belum dibukukan'}</p>
      {b.tanpaHarga > 0 && <Uang label="Harga satuan (Rp)" value={harga} onChange={setHarga} />}
      <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} disabled={b.tanpaHarga > 0 && !angka(harga)}
        onClick={() => void kirim({ aksi: 'nilai_awal', materialId: b.id, hargaSatuan: angka(harga) })}>
        Simpan nilai awal
      </button>
    </fieldset>
  );
}

function NilaiAlat({ a, aset, kirim }: { a: Data['alatBelum'][number]; aset: Data['aset']; kirim: Kirim }) {
  const [harga, setHarga] = useState('');
  const [tanggalBeli, setTanggalBeli] = useState('');
  const [umur, setUmur] = useState('');
  const [asetId, setAsetId] = useState('');
  const siap = asetId || (angka(harga) && tanggalBeli && angka(umur));
  return (
    <fieldset className="card form-col" aria-label={a.nama}>
      <p><strong>{a.nama}</strong></p>
      <label className="field">
        <span>Sudah tercatat sebagai aset tetap?</span>
        <select value={asetId} onChange={(e) => setAsetId(e.target.value)}>
          <option value="">Belum</option>
          {aset.map((x) => <option key={x.id} value={x.id}>{x.nama}</option>)}
        </select>
      </label>
      {!asetId && (
        <>
          <Uang label="Harga beli per unit (Rp)" value={harga} onChange={setHarga} />
          <div className="field">
            <label htmlFor={`beli-${a.id}`}>Tanggal beli</label>
            <GlassDateField id={`beli-${a.id}`} value={tanggalBeli} onChange={(v) => setTanggalBeli(v > hariIniIso() ? hariIniIso() : v)} buttonClassName="ou-datefield" />
          </div>
          <label className="field">
            <span>Umur pakai (bulan)</span>
            <input inputMode="numeric" value={umur} onChange={(e) => setUmur(e.target.value.replace(/\D/g, ''))} />
          </label>
        </>
      )}
      <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} disabled={!siap}
        onClick={() => void kirim(asetId
          ? { aksi: 'nilai_awal', alatId: a.id, hargaSatuan: 0, asetTetapId: Number(asetId) }
          : { aksi: 'nilai_awal', alatId: a.id, hargaSatuan: angka(harga), tanggalBeli, umurBulan: angka(umur) })}>
        Simpan
      </button>
    </fieldset>
  );
}

function EditNota({ n, kirim }: { n: Nota; kirim: Kirim }) {
  const [buka, setBuka] = useState(false);
  const [baris, setBaris] = useState(() => n.baris.map((b) => ({ urut: b.urut, jumlah: String(b.jumlah), total: berpemisah(String(b.total)) })));
  const ubah = (urut: number, u: object) => setBaris((s) => s.map((b) => (b.urut === urut ? { ...b, ...u } : b)));
  return (
    <fieldset className="card form-col" aria-label={`Isi nota ${fmtTanggal(n.tanggal)} ${rupiah(n.total)}`}>
      <p><strong>{fmtTanggal(n.tanggal)}</strong> — {rupiah(n.total)} — {n.baris.map((b) => `${b.nama} × ${b.jumlah}`).join(', ')}</p>
      <button type="button" className="btn tabel secondary" style={{ alignSelf: 'flex-start' }} aria-expanded={buka} onClick={() => setBuka(!buka)}>Ubah</button>
      {buka && (
        <>
          {n.baris.map((b, i) => (
            <div key={b.urut} className="form-col">
              <label className="field">
                <span>Jumlah {b.nama}</span>
                <input inputMode="decimal" disabled={b.alatId != null} value={baris[i].jumlah} onChange={(e) => ubah(b.urut, { jumlah: e.target.value.replace(/[^\d.]/g, '') })} />
              </label>
              <Uang label={`Harga total ${b.nama}`} value={baris[i].total} onChange={(v) => ubah(b.urut, { total: v })} />
            </div>
          ))}
          <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} disabled={baris.some((b) => !Number(b.jumlah) || !angka(b.total))}
            onClick={() => void kirim({ aksi: 'edit', notaId: n.id, baris: baris.map((b) => ({ urut: b.urut, jumlah: Number(b.jumlah), total: angka(b.total) })) })
              .then((ok) => ok && setBuka(false))}>
            Simpan perubahan
          </button>
        </>
      )}
    </fieldset>
  );
}

export default function PembelianPanel({ onBerubah }: { onBerubah: () => unknown }) {
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState('');
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    try {
      setData(await minta(URL_API));
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat.');
    }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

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
  if (!data.aktif) return <div className="banner info"><span>Database Inventory belum tersambung, atau tanggal mulai jurnal inventory belum diisi.</span></div>;

  return (
    <div className="form-col" style={{ gap: 20 }}>
      {galat && <div className="banner error" role="alert"><span>{galat}</span></div>}
      <section className="form-col">
        <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>Belum dilengkapi</h2>
        {data.belumLengkap.length === 0 && <p className="muted">Semua pembelian sudah punya sumber dana.</p>}
        {data.belumLengkap.map((n) => <Lengkapi key={n.notaId} n={n} akunKas={data.akunKas} kirim={kirim} />)}
      </section>
      <section className="form-col">
        <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>Belum bernilai</h2>
        {data.belumBernilai.length + data.alatBelum.length === 0 && <p className="muted">Semua barang sudah bernilai.</p>}
        {data.belumBernilai.map((b) => <NilaiBahan key={b.id} b={b} kirim={kirim} />)}
        {data.alatBelum.map((a) => <NilaiAlat key={a.id} a={a} aset={data.aset} kirim={kirim} />)}
      </section>
      <section className="form-col">
        <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>Nota pembelian</h2>
        {data.nota.length === 0 && <p className="muted">Belum ada nota. Nota dicatat di Inventory → Pembelian.</p>}
        {data.nota.map((n) => <EditNota key={`${n.id}-${n.total}`} n={n} kirim={kirim} />)}
      </section>
    </div>
  );
}
