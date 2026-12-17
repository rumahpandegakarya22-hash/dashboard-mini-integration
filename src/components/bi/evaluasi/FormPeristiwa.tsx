'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { JENIS_PERISTIWA } from '@/lib/bi/evaluasi/peristiwa';

type Peristiwa = { id: number; tanggal: string; jenis: string; catatan: string };

/** Catat renovasi, promosi, dll. supaya periode itu tidak ikut dihitung sebagai bukti elastisitas. */
export default function FormPeristiwa({ lokasi, daftar }: { lokasi: string; daftar: Peristiwa[] }) {
  const router = useRouter();
  const [tanggal, setTanggal] = useState('');
  const [jenis, setJenis] = useState<string>('renovasi');
  const [catatan, setCatatan] = useState('');
  const [pesan, setPesan] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);

  async function kirim(url: string, init: RequestInit, ok: string) {
    setSibuk(true); setPesan(null);
    try {
      const res = await fetch(url, init);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Gagal (${res.status})`);
      setPesan(ok); router.refresh();
    } catch (e) { setPesan((e as Error).message); } finally { setSibuk(false); }
  }

  return (
    <div>
      <h3 style={{ fontSize: 14 }}>Catatan peristiwa harga</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <label className="kalk-field"><span className="kalk-field__label">Tanggal</span><input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} /></label>
        <label className="kalk-field"><span className="kalk-field__label">Jenis</span>
          <select value={jenis} onChange={(e) => setJenis(e.target.value)}>{JENIS_PERISTIWA.map((j) => <option key={j}>{j}</option>)}</select></label>
        <label className="kalk-field"><span className="kalk-field__label">Catatan</span><input type="text" maxLength={300} value={catatan} onChange={(e) => setCatatan(e.target.value)} /></label>
        <button type="button" className="kalk-btn" disabled={sibuk}
          onClick={() => kirim('/api/bi/peristiwa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lokasi, tanggal, jenis, catatan }) }, 'Peristiwa tercatat.').then(() => setCatatan(''))}>
          Tambah peristiwa
        </button>
      </div>
      <p role="status" className="muted" style={{ minHeight: '1.4em' }}>{pesan ?? ' '}</p>
      {daftar.length === 0 ? <p className="muted">Belum ada peristiwa.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {daftar.map((p) => (
            <li key={p.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '4px 0' }}>
              <span>{p.tanggal}</span><strong>{p.jenis}</strong><span style={{ flex: 1 }}>{p.catatan}</span>
              <button type="button" className="kalk-btn ghost" disabled={sibuk} onClick={() => kirim(`/api/bi/peristiwa?id=${p.id}`, { method: 'DELETE' }, 'Peristiwa dihapus.')} aria-label={`Hapus peristiwa ${p.tanggal}`}>Hapus</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
