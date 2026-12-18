'use client';

import { useMemo, useState } from 'react';
import { hitungSemua, type HasilKelayakan as Hasil } from '@/lib/bi/kelayakan/hitung';
import type { SpekVariabel } from '@/lib/bi/kelayakan/monte-carlo';
import { terapkanAngkaAwal, type AngkaAwal } from '@/lib/bi/kelayakan/angka-awal';
import { TEMPLATE } from '@/lib/bi/kelayakan/template';
import type { RingkasanSkenario } from '@/lib/bi/kelayakan/simpan';
import type { InputKelayakan } from '@/lib/bi/kelayakan/tipe';
import FormInput from './FormInput';
import HasilKelayakan from './HasilKelayakan';
import BandingSkenario from './BandingSkenario';

const API = '/api/bi/kelayakan';
type Pesan = { ok: boolean; teks: string } | null;

async function panggil(method: 'GET' | 'POST' | 'PUT', url = API, body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `Gagal (${res.status})`);
  return j;
}

/** lokasi: id lokasi terpilih di filter ('' = semua); operasional: apakah lokasi itu punya data untuk disalin. */
export default function KelayakanBisnis({ lokasi, operasional, awal }: { lokasi: string; operasional: boolean; awal: RingkasanSkenario[] }) {
  const [input, setInput] = useState<InputKelayakan>(() => structuredClone(TEMPLATE.kosong));
  const [spek, setSpek] = useState<SpekVariabel[]>([]);
  const [aktifId, setAktifId] = useState<number | null>(null);
  const [daftar, setDaftar] = useState<RingkasanSkenario[]>(awal);
  const [hasilServer, setHasilServer] = useState<Hasil | null>(null);
  const [hasilMc, setHasilMc] = useState<Hasil | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<Pesan>(null);

  // Pratinjau tanpa Monte Carlo: ringan untuk tiap ketikan. Simulasi dijalankan lewat tombol atau saat simpan (server).
  const pratinjau = useMemo(() => hitungSemua(input, [], { iterasi: 100, seed: 1 }), [input]);
  const tampil = hasilMc ?? hasilServer ?? pratinjau;

  const ubah = (f: (i: InputKelayakan) => void) => { setInput((p) => { const n = structuredClone(p); f(n); return n; }); setHasilServer(null); setHasilMc(null); };
  const muatDaftar = async () => setDaftar((await panggil('GET', `${API}?lokasi=${encodeURIComponent(lokasi)}`)).skenario);

  async function jalan(f: () => Promise<void>) {
    setSibuk(true); setPesan(null);
    try { await f(); } catch (e) { setPesan({ ok: false, teks: (e as Error).message }); } finally { setSibuk(false); }
  }

  const dariTemplate = (k: keyof typeof TEMPLATE) => { setInput(structuredClone(TEMPLATE[k])); setSpek([]); setAktifId(null); setHasilServer(null); setHasilMc(null); setPesan(null); };

  const isiAngkaAwal = () => jalan(async () => {
    const r: { angkaAwal: AngkaAwal | null } = await panggil('POST', `${API}?angka-awal=${encodeURIComponent(lokasi)}`);
    if (!r.angkaAwal) throw new Error('Lokasi ini belum punya data operasional untuk disalin.');
    setInput((p) => terapkanAngkaAwal(p, r.angkaAwal!)); setHasilServer(null); setHasilMc(null);
    setPesan({ ok: true, teks: `Disalin dari ${r.angkaAwal.bulanDipakai} bulan terakhir (${r.angkaAwal.jumlahKamar} kamar). Ini salinan, bukan tautan.` });
  });

  const simpan = (baru: boolean) => jalan(async () => {
    const body = { ...(aktifId !== null && !baru ? { id: aktifId } : {}), nama: input.nama.trim() || 'Tanpa nama', ...(aktifId !== null && !baru ? {} : { lokasi: lokasi || null }), input, spekMc: spek };
    const r = await panggil(aktifId !== null && !baru ? 'PUT' : 'POST', API, body);
    setAktifId(r.id); setHasilServer(r.hasil); setHasilMc(null);
    await muatDaftar();
    setPesan({ ok: true, teks: 'Skenario tersimpan.' });
  });

  const buka = (s: RingkasanSkenario) => {
    if (!s.berkas) return setPesan({ ok: false, teks: 'Data skenario ini rusak dan tidak bisa dibuka.' });
    setInput(s.berkas.input); setSpek(s.berkas.spekMc); setAktifId(s.id); setHasilServer(s.hasil); setHasilMc(null); setPesan(null);
  };

  const hapus = () => aktifId !== null && jalan(async () => {
    await panggil('PUT', API, { id: aktifId, hapus: true });
    setAktifId(null); await muatDaftar(); setPesan({ ok: true, teks: 'Skenario dihapus.' });
  });

  const simulasi = () => jalan(async () => { setHasilMc(hitungSemua(input, spek, { iterasi: 2000, seed: 1 })); });

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
        <label className="kalk-field">
          <span className="kalk-field__label">Skenario tersimpan</span>
          <select value={aktifId ?? ''} onChange={(e) => { const s = daftar.find((x) => x.id === Number(e.target.value)); if (s) buka(s); else { setAktifId(null); } }}>
            <option value="">— Skenario baru —</option>
            {daftar.map((s) => <option key={s.id} value={s.id}>{s.nama}</option>)}
          </select>
        </label>
        <label className="kalk-field">
          <span className="kalk-field__label">Nama</span>
          <input type="text" maxLength={80} value={input.nama} onChange={(e) => ubah((i) => { i.nama = e.target.value; })} />
        </label>
        <button type="button" className="kalk-btn" disabled={sibuk} onClick={() => simpan(false)}>Simpan</button>
        <button type="button" className="kalk-btn ghost" disabled={sibuk} onClick={() => simpan(true)}>Simpan sebagai baru</button>
        {aktifId !== null && <button type="button" className="kalk-btn danger" disabled={sibuk} onClick={hapus}>Hapus</button>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="kalk-btn ghost" onClick={() => dariTemplate('kosong')}>Template: Kosong</button>
          <button type="button" className="kalk-btn ghost" onClick={() => dariTemplate('reposisi_kost')}>Template: Reposisi kost premium</button>
          <button type="button" className="kalk-btn ghost" disabled={sibuk || !operasional} title={operasional ? '' : 'Pilih lokasi operasional (Properti A) di filter'} onClick={isiAngkaAwal}>Isi angka awal dari data</button>
        </span>
      </section>
      <p role="status" className={pesan ? (pesan.ok ? 'kalk-ok' : 'kalk-err') : 'kalk-status-kosong'}>{pesan?.teks ?? ' '}</p>

      <FormInput input={input} ubah={ubah} spek={spek} setSpek={(s) => { setSpek(s); setHasilServer(null); setHasilMc(null); }} />

      <section>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ fontSize: 16, margin: 0 }}>Hasil</h2>
          <button type="button" className="kalk-btn ghost" disabled={sibuk || spek.length === 0} onClick={simulasi}>Jalankan simulasi</button>
          {hasilServer && !hasilMc && <span className="muted" style={{ fontSize: 12 }}>dihitung server</span>}
        </div>
        <HasilKelayakan hasil={tampil} />
      </section>

      <section>
        <h2 style={{ fontSize: 16 }}>Bandingkan skenario tersimpan</h2>
        <BandingSkenario daftar={daftar} />
      </section>
    </div>
  );
}
