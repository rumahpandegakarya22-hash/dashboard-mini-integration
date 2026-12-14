'use client';

import { useEffect, useState } from 'react';
import { CircleAlert, LoaderCircle, Save } from 'lucide-react';
import { GlassDateField } from '@/components/ui/GlassCalendar';
import FileUploadCard from '@/components/ui/FileUploadCard';
import type { Akun } from '@/lib/akuntansi/akun';
import { ringkasan, skemaTransaksi, type InputTransaksi } from '@/lib/akuntansi/jenis';
import { hariIniIso } from '@/lib/format-tanggal';
import { minta } from './KeuanganPanel';

type Jenis = InputTransaksi['jenis'];
type Arah = 'keluar' | 'masuk' | 'pindah';

const KEJADIAN: Record<Arah, [Jenis, string][]> = {
  keluar: [['beban', 'Bayar tagihan atau beban'], ['bayar_utang', 'Bayar utang'], ['cicilan_pinjaman', 'Cicilan pinjaman bank'], ['prive', 'Diambil pemilik (prive)']],
  masuk: [['pendapatan_lain', 'Pendapatan selain sewa'], ['modal', 'Setoran modal pemilik'], ['pinjaman', 'Pinjaman bank cair'], ['saldo_awal', 'Saldo awal']],
  pindah: [['pindah_kas', 'Pindah antar kas atau bank']]
};
const ARAH: [Arah, string][] = [['keluar', 'Uang keluar'], ['masuk', 'Uang masuk'], ['pindah', 'Pindah kas']];

export interface IsiAwal { kunci: string; input: InputTransaksi; tanggal: string; keterangan: string; lampiranId: string }

const angka = (s: string) => Number(s.replace(/\D/g, '') || 0);
const berpemisah = (s: string) => (s ? angka(s).toLocaleString('id-ID') : '');

/** Nilai field form dari input tersimpan, untuk "isi ulang". */
function keField(i?: InputTransaksi): Record<string, string> {
  if (!i) return {};
  return Object.fromEntries(
    Object.entries(i)
      .filter(([k]) => k !== 'jenis')
      .map(([k, v]) => [k, k === 'nominal' || k === 'pokok' || k === 'bunga' ? berpemisah(String(v)) : String(v)])
  );
}

function susunInput(jenis: Jenis, f: Record<string, string>) {
  const k = (n: string) => Number(f[n] || 0);
  const mentah = {
    jenis,
    akun: k('akun'), kas: k('kas'), dari: k('dari'), ke: k('ke'),
    sumber: f.sumber === 'belum_dibayar' || f.sumber === 'pribadi' ? f.sumber : k('sumber'),
    nominal: angka(f.nominal ?? ''), pokok: angka(f.pokok ?? ''), bunga: angka(f.bunga ?? '')
  };
  const r = skemaTransaksi.safeParse(mentah);
  return r.success ? r.data : null;
}

export default function FormTransaksi({ akun, owner, isiAwal, onTersimpan, onIsiAwalTerpakai }: {
  akun: Akun[]; owner: boolean; isiAwal?: IsiAwal | null; onTersimpan: () => unknown; onIsiAwalTerpakai: () => void;
}) {
  const jenisAwal = isiAwal?.input.jenis;
  const arahAwal = jenisAwal ? ARAH.find(([a]) => KEJADIAN[a].some(([j]) => j === jenisAwal))?.[0] : undefined;
  const [arah, setArah] = useState<Arah | ''>(arahAwal ?? '');
  const [jenis, setJenis] = useState<Jenis | ''>(jenisAwal ?? '');
  const [f, setF] = useState<Record<string, string>>(() => keField(isiAwal?.input));
  const [tanggal, setTanggal] = useState(() => isiAwal?.tanggal ?? hariIniIso());
  const [keterangan, setKeterangan] = useState(isiAwal?.keterangan ?? '');
  const [lampiranId, setLampiranId] = useState(isiAwal?.lampiranId ?? '');
  const [berkas, setBerkas] = useState<{ nama: string; ukuran?: number } | null>(isiAwal ? { nama: 'Lampiran sebelumnya' } : null);
  const [pratinjau, setPratinjau] = useState('');
  const [id, setId] = useState(() => crypto.randomUUID());
  const [unggah, setUnggah] = useState(false);
  const [kirim, setKirim] = useState(false);
  const [galat, setGalat] = useState('');
  const [pesan, setPesan] = useState('');

  useEffect(() => () => { if (pratinjau) URL.revokeObjectURL(pratinjau); }, [pratinjau]);

  const input = jenis ? susunInput(jenis, f) : null;
  const nama = (kode: number) => akun.find((a) => a.kode === kode)?.nama ?? String(kode);
  const ubah = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));

  const aktif = akun.filter((a) => a.aktif);
  const kas = aktif.filter((a) => a.kasBank);
  const kelompok = (k: Akun['kelompok'], kecuali: number[]) => aktif.filter((a) => a.kelompok === k && !kecuali.includes(a.kode));

  function hapusLampiran() {
    setLampiranId(''); setBerkas(null); setPratinjau('');
  }

  async function pilihBerkas(file: File) {
    setGalat(''); hapusLampiran();
    if (file.size > 2 * 1024 * 1024) return setGalat('Ukuran file melebihi 2 MB.');
    setBerkas({ nama: file.name, ukuran: file.size });
    setUnggah(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', 'nota');
      const r = await minta<{ fileId: string }>('/api/ops/upload', { method: 'POST', body: fd });
      setLampiranId(r.fileId);
      setPratinjau(URL.createObjectURL(file));
    } catch (e) {
      setBerkas(null);
      setGalat(e instanceof Error ? e.message : 'Unggah gagal.');
    } finally {
      setUnggah(false);
    }
  }

  async function simpan(tetapSimpan = false) {
    if (!input) return;
    setKirim(true); setGalat(''); setPesan('');
    try {
      await minta('/api/ops/keuangan/transaksi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, tanggal, keterangan, lampiranId, input, tetapSimpan })
      });
      setPesan(`Tersimpan. ${ringkasan(input, nama)}`);
      setF({}); setKeterangan(''); hapusLampiran(); setJenis(''); setArah(''); setTanggal(hariIniIso());
      onIsiAwalTerpakai();
      setId(crypto.randomUUID());
      await onTersimpan();
    } catch (e) {
      const err = e as Error & { kode?: string };
      if (err.kode === 'MIRIP' && window.confirm(err.message)) return simpan(true);
      setGalat(err.message || 'Gagal menyimpan.');
    } finally {
      setKirim(false);
    }
  }

  const pilihAkun = (field: string, label: string, daftar: Akun[], tambahan: [string, string][] = []) => (
    <div className="field">
      <label htmlFor={`trx-${field}`}>{label} <span className="req">*</span></label>
      <select id={`trx-${field}`} value={f[field] ?? ''} onChange={(e) => ubah(field, e.target.value)}>
        <option value="">Pilih…</option>
        {daftar.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
        {tambahan.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
  const isiUang = (field: string, label: string, wajib = true) => (
    <div className="field">
      <label htmlFor={`trx-${field}`}>{label} {wajib && <span className="req">*</span>}</label>
      <input id={`trx-${field}`} inputMode="numeric" autoComplete="off" placeholder="0" value={f[field] ?? ''} onChange={(e) => ubah(field, berpemisah(e.target.value.replace(/\D/g, '')))} />
    </div>
  );

  return (
    <form className="card form-col" onSubmit={(e) => { e.preventDefault(); void simpan(); }}>
      {galat && <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>}
      {pesan && <div className="banner info" role="status"><span>{pesan}</span></div>}

      <div className="pl-tab" role="group" aria-label="Arah uang" style={{ marginBottom: 16 }}>
        {ARAH.map(([a, label]) => (
          <button key={a} type="button" aria-pressed={arah === a} onClick={() => { setArah(a); setJenis(a === 'pindah' ? 'pindah_kas' : ''); setF({}); setPesan(''); setGalat(''); }}>{label}</button>
        ))}
      </div>

      {arah && arah !== 'pindah' && (
        <div className="field">
          <label htmlFor="trx-kejadian">Kejadian <span className="req">*</span></label>
          <select id="trx-kejadian" value={jenis} onChange={(e) => { setJenis(e.target.value as Jenis | ''); setF({}); }}>
            <option value="">Pilih…</option>
            {KEJADIAN[arah].filter(([j]) => j !== 'saldo_awal' || owner).map(([j, label]) => <option key={j} value={j}>{label}</option>)}
          </select>
        </div>
      )}

      {jenis && (
        <>
          {jenis === 'beban' && pilihAkun('akun', 'Jenis beban', kelompok('Beban', [5007]))}
          {jenis === 'beban' && pilihAkun('sumber', 'Sumber dana', kas, [['belum_dibayar', 'Belum dibayar (jadi utang)'], ['pribadi', 'Uang pribadi pemilik']])}
          {jenis === 'bayar_utang' && pilihAkun('akun', 'Utang yang dibayar', kelompok('Liabilitas', [2004, 2005, 2009, 2501]))}
          {jenis === 'pendapatan_lain' && pilihAkun('akun', 'Jenis pendapatan', kelompok('Pendapatan', [4001, 4005, 4901]))}
          {jenis === 'modal' && pilihAkun('akun', 'Jenis modal', aktif.filter((a) => a.kode === 3001 || a.kode === 3002))}
          {jenis === 'pindah_kas' && pilihAkun('dari', 'Dari', kas)}
          {jenis === 'pindah_kas' && pilihAkun('ke', 'Ke', kas.filter((a) => String(a.kode) !== f.dari))}
          {jenis !== 'beban' && jenis !== 'pindah_kas' && pilihAkun('kas', arah === 'keluar' ? 'Sumber dana' : 'Masuk ke', kas)}
          {jenis === 'cicilan_pinjaman' ? (
            <>
              {isiUang('pokok', 'Pokok')}
              {isiUang('bunga', 'Bunga', false)}
            </>
          ) : isiUang('nominal', 'Nominal')}
          <div className="field">
            <label htmlFor="trx-tanggal">Tanggal <span className="req">*</span></label>
            <GlassDateField id="trx-tanggal" value={tanggal} onChange={(v) => setTanggal(v > hariIniIso() ? hariIniIso() : v)} buttonClassName="ou-datefield" />
          </div>
          <div className="field">
            <label htmlFor="trx-keterangan">Keterangan <span className="req">*</span></label>
            <input id="trx-keterangan" value={keterangan} maxLength={300} onChange={(e) => setKeterangan(e.target.value)} />
          </div>
          <FileUploadCard
            id="trx-lampiran"
            accept="image/png,image/jpeg"
            judul="Lampiran bukti (wajib)"
            deskripsi="Foto nota, kuitansi, atau bukti transfer"
            petunjuk="JPG atau PNG, maksimal 2 MB."
            berkas={berkas}
            uploading={unggah}
            done={!!lampiranId}
            disabled={unggah || kirim}
            onPick={(file) => void pilihBerkas(file)}
            onRemove={hapusLampiran}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {pratinjau && <img src={pratinjau} alt="Pratinjau lampiran" style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain', alignSelf: 'flex-start' }} />}
          {input && <div className="banner info"><span>{ringkasan(input, nama)}</span></div>}
          <button type="submit" className="btn" disabled={!input || !lampiranId || !keterangan.trim() || !tanggal || kirim || unggah} style={{ alignSelf: 'flex-start' }}>
            {kirim ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />} Simpan
          </button>
        </>
      )}
    </form>
  );
}
