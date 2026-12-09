'use client';

import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle, Plus, Save } from 'lucide-react';
import type { AturanKri } from '@/lib/kri/hitung';
import type { FasilitasKri } from '@/lib/kri/db';

const API = '/api/ops/admin/aturan-kri';
const API_FASILITAS = `${API}/fasilitas`;

interface Form {
  id?: number;
  nama: string;
  fasilitas: string;
  jenisPerawatan: string;
  intervalHari: string;
  akanDatangHari: string;
  tanggalAwal: string;
  aktif: boolean;
}

const KOSONG: Form = { nama: '', fasilitas: '', jenisPerawatan: '', intervalHari: '90', akanDatangHari: '14', tanggalAwal: '', aktif: true };

const dariAturan = (a: AturanKri): Form => ({
  id: a.id, nama: a.nama, fasilitas: a.fasilitas, jenisPerawatan: a.jenisPerawatan ?? '',
  intervalHari: String(a.intervalHari), akanDatangHari: String(a.akanDatangHari), tanggalAwal: a.tanggalAwal, aktif: a.aktif,
});

export default function AturanKriPanel() {
  const [daftar, setDaftar] = useState<AturanKri[] | null>(null);
  const [fasilitas, setFasilitas] = useState<FasilitasKri[]>([]);
  const [namaBaru, setNamaBaru] = useState('');
  const [form, setForm] = useState<Form>(KOSONG);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);

  async function panggil(method: 'GET' | 'PUT', body?: unknown): Promise<boolean> {
    setSibuk(true);
    try {
      const res = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memproses.');
      setDaftar(json.data);
      return true;
    } catch (e) {
      setPesan({ ok: false, teks: e instanceof Error ? e.message : 'Gagal memproses.' });
      return false;
    } finally {
      setSibuk(false);
    }
  }

  async function panggilFasilitas(method: 'GET' | 'POST' | 'PATCH', body?: unknown): Promise<boolean> {
    setSibuk(true);
    try {
      const res = await fetch(API_FASILITAS, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memproses.');
      setFasilitas(json.data);
      return true;
    } catch (e) {
      setPesan({ ok: false, teks: e instanceof Error ? e.message : 'Gagal memproses.' });
      return false;
    } finally {
      setSibuk(false);
    }
  }

  useEffect(() => {
    void panggil('GET');
    void panggilFasilitas('GET');
  }, []);

  async function tambah(e: React.FormEvent) {
    e.preventDefault();
    setPesan(null);
    if (await panggilFasilitas('POST', { data: { nama: namaBaru } })) {
      setPesan({ ok: true, teks: 'Fasilitas ditambahkan.' });
      setNamaBaru('');
    }
  }

  async function ubahAktif(f: FasilitasKri) {
    setPesan(null);
    await panggilFasilitas('PATCH', { data: { id: f.id, aktif: !f.aktif } });
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    setPesan(null);
    const data = {
      id: form.id,
      nama: form.nama,
      fasilitas: form.fasilitas,
      jenisPerawatan: form.jenisPerawatan,
      intervalHari: Number(form.intervalHari),
      akanDatangHari: Number(form.akanDatangHari),
      tanggalAwal: form.tanggalAwal,
      aktif: form.aktif,
    };
    if (await panggil('PUT', { data })) {
      setPesan({ ok: true, teks: 'Aturan tersimpan.' });
      setForm(KOSONG);
    }
  }

  const isi = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {pesan && (
        <div className={`banner ${pesan.ok ? 'success' : 'error'}`} role={pesan.ok ? 'status' : 'alert'}>
          {pesan.ok ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
          <span>{pesan.teks}</span>
        </div>
      )}

      <section className="card">
        <h2 className="section-title">Fasilitas yang dipantau</h2>
        <p className="muted" style={{ margin: '4px 0 12px' }}>Daftar ini jadi satu-satunya pilihan Fasilitas/Item di form Perawatan Preventif dan di aturan KRI.</p>
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: '0 0 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {fasilitas.map((f) => (
            <li key={f.id} style={{ display: 'flex', gap: 8, alignItems: 'center', opacity: f.aktif ? 1 : 0.55 }}>
              <span style={{ flex: 1 }}>{f.nama}{f.aktif ? '' : ' (nonaktif)'}</span>
              <button type="button" className="btn-plain" disabled={sibuk} onClick={() => ubahAktif(f)}>{f.aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>
            </li>
          ))}
        </ul>
        <form onSubmit={tambah} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input aria-label="Nama fasilitas baru" value={namaBaru} onChange={(e) => setNamaBaru(e.target.value)} placeholder="Mis. Pompa Air" disabled={sibuk} style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" className="btn compact" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} disabled={sibuk || !namaBaru.trim()}><Plus size={16} /> Tambah</button>
        </form>
      </section>

      <section className="card">
        <h2 className="section-title">Daftar aturan</h2>
        {!daftar ? (
          <p className="muted">{sibuk ? 'Memuat…' : 'Daftar belum termuat.'}</p>
        ) : daftar.length === 0 ? (
          <p className="muted">Belum ada aturan. Tambahkan di bawah.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Nama</th><th>Fasilitas</th><th>Jenis</th><th>Interval</th><th>Akan datang</th><th>Tanggal awal</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {daftar.map((a) => (
                  <tr key={a.id} style={a.aktif ? undefined : { opacity: 0.55 }}>
                    <td>{a.nama}</td>
                    <td>{a.fasilitas}</td>
                    <td>{a.jenisPerawatan ?? 'Semua jenis'}</td>
                    <td>{a.intervalHari} hari</td>
                    <td>{a.akanDatangHari} hari</td>
                    <td>{a.tanggalAwal}</td>
                    <td>{a.aktif ? 'Aktif' : 'Nonaktif'}</td>
                    <td><button type="button" className="btn-plain" onClick={() => { setForm(dariAturan(a)); setPesan(null); }}>Ubah</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="section-title">{form.id ? 'Ubah aturan' : 'Tambah aturan'}</h2>
        <form className="form-col" onSubmit={simpan} style={{ marginTop: 12 }}>
          <fieldset disabled={sibuk} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="field">
              <label htmlFor="kri-nama">Nama KRI</label>
              <input id="kri-nama" value={form.nama} onChange={isi('nama')} placeholder="Servis AC" />
            </div>
            <div className="field">
              <label htmlFor="kri-fasilitas">Fasilitas</label>
              <select id="kri-fasilitas" value={form.fasilitas} onChange={(e) => setForm({ ...form, fasilitas: e.target.value })}>
                <option value="">Pilih…</option>
                {fasilitas.filter((f) => f.aktif || f.nama === form.fasilitas).map((f) => <option key={f.id} value={f.nama}>{f.nama}</option>)}
              </select>
              <small className="muted">Tambah fasilitas baru di bagian atas halaman ini.</small>
            </div>
            <div className="field">
              <label htmlFor="kri-jenis">Jenis perawatan</label>
              <input id="kri-jenis" value={form.jenisPerawatan} onChange={isi('jenisPerawatan')} placeholder="Pembersihan Berkala" />
              <small className="muted">Kosongkan untuk semua jenis perawatan.</small>
            </div>
            <div className="field">
              <label htmlFor="kri-interval">Interval (hari)</label>
              <input id="kri-interval" type="number" inputMode="numeric" value={form.intervalHari} onChange={isi('intervalHari')} />
            </div>
            <div className="field">
              <label htmlFor="kri-akan">Peringatan akan datang (hari sebelum jatuh tempo)</label>
              <input id="kri-akan" type="number" inputMode="numeric" value={form.akanDatangHari} onChange={isi('akanDatangHari')} />
            </div>
            <div className="field">
              <label htmlFor="kri-awal">Terakhir dilakukan (tanggal awal)</label>
              <input id="kri-awal" type="date" value={form.tanggalAwal} onChange={isi('tanggalAwal')} />
              <small className="muted">Dipakai bila belum ada tiket Selesai yang cocok.</small>
            </div>
            <div className="switch-row">
              <div className="switch-label">Aktif</div>
              <label className="switch" aria-label="Aktif">
                <input type="checkbox" checked={form.aktif} onChange={(e) => setForm({ ...form, aktif: e.target.checked })} />
                <span className="track" />
                <span className="thumb" />
              </label>
            </div>
          </fieldset>
          <div className="btn-row">
            <button type="submit" className="btn compact" disabled={sibuk}>
              {sibuk ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
              Simpan
            </button>
            {form.id && (
              <button type="button" className="btn-plain" onClick={() => setForm(KOSONG)}>
                <Plus size={16} /> Aturan baru
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
