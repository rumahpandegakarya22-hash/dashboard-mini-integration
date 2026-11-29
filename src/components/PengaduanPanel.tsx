'use client';

import { useEffect, useState } from 'react';
import { CircleAlert, LoaderCircle, MessageSquareWarning, Paperclip } from 'lucide-react';
import { STATUS_PENGADUAN, type StatusPengaduan } from '@/lib/core/complain';
import OriginSelect from '@/components/ui/OriginSelect';
import { labelBulan } from '@/lib/laporan-bulanan/periode';

interface Aduan {
  id: string;
  penghuni?: string; // kosong pada masukan anonim
  tipe: string; // Saran / Kritik / Komplain — panel ini menampilkan ketiganya
  kategori: string;
  judul: string;
  isi: string;
  status: StatusPengaduan;
  dilaporkan: string;
  selesai?: string | null;
  tanggapan: string;
  ditanggapiOleh: string | null;
  ditanggapiPada: string | null;
  foto?: string[];
}

const KELAS_STATUS: Record<StatusPengaduan, string> = {
  Menunggu: 'prio-badge hot',
  Diproses: 'prio-badge',
  Selesai: 'prio-badge',
  Dibatalkan: 'prio-badge'
};

export default function PengaduanPanel({ anonim = false }: { anonim?: boolean }) {
  const endpoint = anonim ? '/api/ops/masukan-anonim' : '/api/ops/pengaduan';
  const judulPanel = anonim ? 'Masukan Anonim' : 'Pengaduan Penghuni';
  const sebutan = anonim ? 'masukan anonim' : 'pengaduan';
  const [data, setData] = useState<Aduan[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sukses, setSukses] = useState('');
  const [semua, setSemua] = useState(false);
  const [draft, setDraft] = useState<Record<string, { status: StatusPengaduan; tanggapan: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function load(filterSemua = semua) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${endpoint}${filterSemua ? '?filter=semua' : ''}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Gagal memuat ${sebutan}.`);
      setData(json.data);
      setDraft(
        Object.fromEntries(
          (json.data as Aduan[]).map((a) => [a.id, { status: a.status, tanggapan: a.tanggapan }])
        )
      );
    } catch (e: any) {
      setError(e.message || `Gagal memuat ${sebutan}.`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(false);
  }, []);

  async function simpan(a: Aduan) {
    const d = draft[a.id];
    if (!d) return;
    setBusy(a.id);
    setError('');
    setSukses('');
    try {
      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: a.id, status: d.status, tanggapan: d.tanggapan })
      });
      const json = await res.json();
      if (res.status === 409) await load(); // dibatalkan penghuni sejak daftar dimuat
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.');
      setSukses(
        `${anonim ? 'Masukan' : 'Pengaduan'} "${a.judul}" diperbarui jadi ${d.status}. ` +
          (anonim ? 'Penghuni bisa membaca tanggapan di aplikasi.' : 'Penghuni dapat notifikasi di sinkronisasi harian berikutnya.')
      );
      await load();
    } catch (e: any) {
      setError(e.message || 'Gagal menyimpan.');
    } finally {
      setBusy(null);
    }
  }

  const ubah = (id: string, patch: Partial<{ status: StatusPengaduan; tanggapan: string }>) =>
    setDraft((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  return (
    <section aria-label={judulPanel} style={{ marginTop: 28 }}>
      <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <MessageSquareWarning size={16} /> {judulPanel}
        {data && <span className="count-badge">{data.length}</span>}
      </h2>

      {error && (
        <div className="banner error" role="alert" style={{ marginBottom: 12 }}>
          <CircleAlert size={16} />
          <span>{error}</span>
        </div>
      )}
      {sukses && (
        <div className="banner info" role="status" style={{ marginBottom: 12 }}>
          <span>{sukses}</span>
        </div>
      )}

      <div className="btn-row" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={semua ? 'btn secondary' : 'btn'}
          onClick={() => {
            setSemua(false);
            load(false);
          }}
        >
          Perlu Ditindak
        </button>
        <button
          type="button"
          className={semua ? 'btn' : 'btn secondary'}
          onClick={() => {
            setSemua(true);
            load(true);
          }}
        >
          Semua
        </button>
      </div>

      {loading && (
        <div className="card" aria-busy="true" aria-label={`Memuat ${sebutan}`}>
          <div className="skeleton" style={{ height: 20, width: '45%' }} />
          <div className="skeleton" style={{ height: 72, marginTop: 14 }} />
          <div className="skeleton" style={{ height: 72, marginTop: 10 }} />
        </div>
      )}

      {!loading && data?.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            {semua ? `Belum ada ${sebutan} sama sekali.` : `Tidak ada ${sebutan} yang perlu ditindak. Rapi.`}
          </p>
        </div>
      )}

      <div className="panel-grid">
        {!loading &&
          data?.map((a) => {
            const d = draft[a.id] ?? { status: a.status, tanggapan: a.tanggapan };
            const menutup = d.status === 'Selesai' || d.status === 'Dibatalkan';
            const berubah = d.status !== a.status || d.tanggapan !== a.tanggapan;
            return (
            <div key={a.id} className="card border-beam">
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <span className={KELAS_STATUS[a.status]}>{a.status}</span>
                <span className="muted" style={{ fontSize: '0.8125rem', minWidth: 0, overflowWrap: 'anywhere' }}>
                  {a.tipe} · {a.kategori} · {anonim ? labelBulan(a.dilaporkan) : a.dilaporkan}
                </span>
              </div>

              <h3 style={{ fontSize: '1rem', margin: '8px 0 2px' }}>{a.judul}</h3>
              {!anonim && (
                <p className="muted" style={{ margin: 0, fontSize: '0.8125rem' }}>
                  {a.penghuni}
                </p>
              )}
              {a.isi && (
                <p style={{ fontSize: '0.875rem', whiteSpace: 'pre-line', marginTop: 10 }}>{a.isi}</p>
              )}

              {!anonim && a.foto && a.foto.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {a.foto.map((url) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" className="btn-plain">
                      <Paperclip size={16} />
                      Lihat foto
                    </a>
                  ))}
                </div>
              )}

              {a.ditanggapiOleh && (
                <p className="muted" style={{ fontSize: '0.75rem', marginTop: 10 }}>
                  Tanggapan terakhir oleh {a.ditanggapiOleh} · {a.ditanggapiPada}
                </p>
              )}

              {anonim && a.status === 'Dibatalkan' ? (
                <>
                  {a.tanggapan && (
                    <p style={{ fontSize: '0.875rem', whiteSpace: 'pre-line', marginTop: 10 }}>Tanggapan: {a.tanggapan}</p>
                  )}
                  <p className="help">Sudah dibatalkan, tidak bisa diubah.</p>
                </>
              ) : (
                <>
                  <div className="field" style={{ marginTop: 12 }}>
                    <label htmlFor={`status-${a.id}`}>Status</label>
                    <OriginSelect
                      id={`status-${a.id}`}
                      ariaLabel="Status"
                      value={d.status}
                      onChange={(v) => ubah(a.id, { status: v as StatusPengaduan })}
                      options={STATUS_PENGADUAN.map((s) => ({ value: s, label: s }))}
                    />
                    {anonim && d.status === 'Dibatalkan' && (
                      <p className="help">Setelah disimpan tidak bisa diubah.</p>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor={`tanggapan-${a.id}`}>
                      Tanggapan {menutup && <span className="req">*</span>}
                    </label>
                    <textarea
                      id={`tanggapan-${a.id}`}
                      rows={3}
                      maxLength={2000}
                      value={d.tanggapan}
                      placeholder="Ditulis untuk penghuni — jelaskan tindakan atau alasannya."
                      onChange={(e) => ubah(a.id, { tanggapan: e.target.value })}
                    />
                    <p className="help">
                      {anonim ? 'Penghuni bisa membaca tanggapan di aplikasi.' : 'Tampil di aplikasi Teman Rara.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    className="btn"
                    disabled={busy === a.id || !berubah || (menutup && !d.tanggapan.trim())}
                    onClick={() => simpan(a)}
                  >
                    {busy === a.id && <LoaderCircle size={18} className="spin" />}
                    {busy === a.id ? 'Menyimpan...' : 'Simpan Tanggapan'}
                  </button>
                </>
              )}
            </div>
            );
          })}
      </div>
    </section>
  );
}
