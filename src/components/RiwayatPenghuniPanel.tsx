'use client';

import { useEffect, useState } from 'react';
import type { TagihanRiwayat } from '@/lib/akuntansi/riwayat';

interface Penghuni { id: string; nama: string; noKamar: string; status: string }

const rp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
const tgl = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const status = (t: TagihanRiwayat) => (t.voidPada ? 'Void' : t.sisa <= 0 ? 'Lunas' : t.dibayar > 0 ? 'Sebagian' : 'Belum bayar');

export default function RiwayatPenghuniPanel() {
  const [daftar, setDaftar] = useState<Penghuni[] | null>(null);
  const [id, setId] = useState('');
  const [tagihan, setTagihan] = useState<TagihanRiwayat[] | null>(null);
  const [galat, setGalat] = useState('');

  useEffect(() => {
    fetch('/api/ops/keuangan/riwayat').then((r) => r.json()).then((j) => (j.ok ? setDaftar(j.data) : setGalat(j.error))).catch(() => setGalat('Gagal memuat penghuni.'));
  }, []);

  useEffect(() => {
    if (!id) return;
    let batal = false;
    setTagihan(null); setGalat('');
    fetch(`/api/ops/keuangan/riwayat?id=${encodeURIComponent(id)}`).then((r) => r.json())
      .then((j) => { if (!batal) (j.ok ? setTagihan(j.data) : setGalat(j.error)); })
      .catch(() => !batal && setGalat('Gagal memuat riwayat.'));
    return () => { batal = true; };
  }, [id]);

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <label>
        Penghuni
        <select value={id} onChange={(e) => setId(e.target.value)} disabled={!daftar}>
          <option value="">{daftar ? 'Pilih penghuni…' : 'Memuat…'}</option>
          {daftar?.map((p) => <option key={p.id} value={p.id}>{p.noKamar} · {p.nama}{p.status === 'Check-in' ? '' : ' (Check-out)'}</option>)}
        </select>
      </label>
      {galat && <p role="alert" className="muted">{galat}</p>}
      {id && !tagihan && !galat && <p className="muted">Memuat riwayat…</p>}
      {tagihan?.length === 0 && <p className="muted">Belum ada tagihan untuk penghuni ini di buku baru.</p>}
      {tagihan?.map((t) => (
        <article key={t.id} className="card" style={{ display: 'grid', gap: 4 }}>
          <strong>{t.nomor} · {t.jenis} · {status(t)}</strong>
          {t.periodeAwal && t.periodeSelesai && <span>Masa sewa {tgl(t.periodeAwal)} – {tgl(t.periodeSelesai)}</span>}
          <span className="muted">Total {rp(t.total)} · Dibayar {rp(t.dibayar)} · Sisa {rp(t.sisa)}</span>
          {t.pembayaran.length === 0 ? <span className="muted">Belum ada pembayaran.</span> : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {t.pembayaran.map((p) => <li key={p.transaksiId}>{p.tanggal} · {rp(p.nominal)}{p.nomor ? ` · ${p.nomor}` : ''}</li>)}
            </ul>
          )}
        </article>
      ))}
    </section>
  );
}
