'use client';

import { useEffect, useState } from 'react';
import { CircleAlert, Download, LoaderCircle } from 'lucide-react';
import Modal from './Modal';
import { fmtTanggal } from '@/lib/format-tanggal';
import { listrikTermasukSewa, umur } from '@/lib/perjanjian/template';

type Row = { no_booking: string; nama_penyewa: string; kamar_no: number; tgl_masuk: string; status_booking: string };
type Isian = Record<string, string>;

const URL_API = '/api/ops/admin/perjanjian';

async function baca<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Gagal memuat.');
  return json as T;
}

export default function PerjanjianPanel() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [aktif, setAktif] = useState<Row | null>(null);
  const [isian, setIsian] = useState<Isian | null>(null);
  const [tanggalLahir, setTanggalLahir] = useState('');
  const [tipeKamar, setTipeKamar] = useState<{ nama: string; harga: string }[]>([]);
  const [galatForm, setGalatForm] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(URL_API).then((r) => baca<{ data: Row[] }>(r)).then((j) => setRows(j.data))
      .catch((e: Error) => setError(e.message));
  }, []);

  async function buka(row: Row) {
    setAktif(row);
    setIsian(null);
    setGalatForm('');
    try {
      const j = await baca<{ tipeKamar: { nama: string; harga: string }[]; tanggalLahir: string; isian: Isian }>(
        await fetch(`${URL_API}?booking=${encodeURIComponent(row.no_booking)}`)
      );
      setTanggalLahir(j.tanggalLahir);
      setTipeKamar(j.tipeKamar);
      setIsian(j.isian);
    } catch (e) {
      setGalatForm(e instanceof Error ? e.message : 'Gagal memuat.');
    }
  }

  // Data sensitif hanya hidup di state ini; dibuang saat form ditutup.
  const tutup = () => { setAktif(null); setIsian(null); };

  async function unduh(e: React.FormEvent) {
    e.preventDefault();
    if (!aktif || !isian) return;
    setBusy(true);
    setGalatForm('');
    try {
      const res = await fetch(URL_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...isian, noBooking: aktif.no_booking })
      });
      if (!res.ok) await baca(res);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'perjanjian.pdf';
      a.click();
      URL.revokeObjectURL(url);
      tutup();
    } catch (err) {
      setGalatForm(err instanceof Error ? err.message : 'Gagal membuat PDF.');
    } finally {
      setBusy(false);
    }
  }

  const usia = isian && tanggalLahir && isian.mulai ? umur(tanggalLahir, isian.mulai) : null;
  const wali = usia !== null && usia < 18;

  const kolom = (nama: string, label: string, opsi: React.InputHTMLAttributes<HTMLInputElement> & { lebar?: boolean } = {}) => {
    const { lebar, ...attr } = opsi;
    return (
      <div className="field" style={lebar ? { gridColumn: '1 / -1' } : undefined}>
        <label htmlFor={`pj-${nama}`}>{label}</label>
        <input id={`pj-${nama}`} autoComplete="off" required {...attr} value={isian?.[nama] ?? ''}
          onChange={(e) => setIsian((v) => v && { ...v, [nama]: e.target.value })} />
      </div>
    );
  };
  const nik = { inputMode: 'numeric' as const, pattern: '[0-9]{16}', maxLength: 16, title: '16 digit angka' };
  const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 };

  return (
    <div>
      {error && <div className="banner error" role="alert"><CircleAlert size={16} /><span>{error}</span></div>}
      {rows === null && !error && <div className="card" aria-busy="true"><div className="skeleton" style={{ height: 20, width: '50%' }} /></div>}
      {rows?.length === 0 && <div className="card"><p className="muted" style={{ margin: 0 }}>Tidak ada booking yang menunggu check-in.</p></div>}

      {rows && rows.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr>{['No. Kamar', 'Nama Penyewa', 'Tgl Masuk', 'Status', 'Aksi'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.no_booking}>
                  <td>{r.kamar_no}</td>
                  <td>{r.nama_penyewa}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtTanggal(r.tgl_masuk)}</td>
                  <td>{r.status_booking}</td>
                  <td>
                    <button type="button" className="btn" style={{ padding: '4px 10px', fontSize: '0.78rem', whiteSpace: 'nowrap' }} onClick={() => buka(r)}>
                      Buat Perjanjian
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!aktif} title="Perjanjian Kontrak Sewa" onClose={tutup} lebar={760}>
        <p className="muted" style={{ margin: '0 0 16px' }}>{aktif?.nama_penyewa}, kamar {aktif?.kamar_no}. Nomor surat dibuat otomatis.</p>
        {galatForm && !isian && <div className="banner error" role="alert"><CircleAlert size={16} /><span>{galatForm}</span></div>}
        {!isian && !galatForm && <div className="skeleton" style={{ height: 120 }} />}
        {isian && !tanggalLahir && (
          <div className="banner error" role="alert">
            <CircleAlert size={16} />
            <span>Tanggal lahir belum ada. Lengkapi dulu di <a href="/ops/m/penghuni-baru">data booking</a>.</span>
          </div>
        )}
        {isian && tanggalLahir && (
          <form onSubmit={unduh} className="form-col">
            <div style={grid}>
              {kolom('nama', 'Nama')}
              {kolom('telp', 'No. telepon', { type: 'tel' })}
              {kolom('pekerjaan', 'Pekerjaan')}
              {kolom('instansi', 'Instansi/kampus')}
              {kolom('kamar', 'Kamar')}
              {kolom('lantai', 'Lantai', { required: false })}
              <div className="field">
                <label htmlFor="pj-tipe">Tipe kamar</label>
                <select id="pj-tipe" required value={isian.tipe} onChange={(e) => {
                  const tipe = e.target.value;
                  const harga = tipeKamar.find((t) => t.nama === tipe)?.harga;
                  setIsian({ ...isian, tipe, ...(harga ? { harga } : {}) });
                }}>
                  <option value="">Pilih tipe</option>
                  {/* Tipe yang tercatat di kamar tetap ditampilkan walau belum ada di daftar tipe. */}
                  {[...new Set([...tipeKamar.map((t) => t.nama), isian.tipe].filter(Boolean))].map((t) => <option key={t}>{t}</option>)}
                </select>
              </div>
              {kolom('mulai', 'Tanggal mulai', { type: 'date' })}
              {kolom('durasi', 'Durasi (bulan)', { type: 'number', min: 1 })}
              {kolom('harga', 'Harga per bulan (Rp)', { inputMode: 'numeric' })}
              {kolom('dp', 'DP (Rp)', { inputMode: 'numeric' })}
              <div className="field">
                <label htmlFor="pj-listrik">Listrik (mengikuti tipe kamar)</label>
                <input id="pj-listrik" readOnly value={!isian.tipe ? '' : listrikTermasukSewa(isian.tipe) ? 'Termasuk sewa' : 'Ditanggung penghuni'} />
              </div>
            </div>
            <hr style={{ width: '100%', border: 0, borderTop: '1px solid var(--border)', margin: '8px 0' }} />
            <div style={grid}>
              {kolom('nik', 'NIK penghuni', nik)}
              {kolom('alamat', 'Alamat sesuai KTP', { lebar: true })}
              {kolom('nikPengelola', 'NIK pengelola', nik)}
            </div>
            <p className="muted" style={{ margin: 0 }}>
              {usia === null ? 'Isi tanggal mulai.' : `Umur saat mulai sewa: ${usia} tahun. ${wali ? 'Perjanjian memakai wali.' : 'Tanpa wali.'}`}
            </p>
            {wali && (
              <div style={grid}>
                {kolom('waliNama', 'Nama wali')}
                {kolom('waliNik', 'NIK wali', nik)}
                {kolom('waliTelp', 'No. telepon wali', { type: 'tel' })}
                {kolom('waliAlamat', 'Alamat wali', { lebar: true })}
              </div>
            )}
            {galatForm && <div className="banner error" role="alert"><CircleAlert size={16} /><span>{galatForm}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn secondary" onClick={tutup}>Batal</button>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? <LoaderCircle size={14} className="spin" /> : <Download size={14} />} Unduh PDF
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
