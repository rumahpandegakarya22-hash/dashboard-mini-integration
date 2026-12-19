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
import { Button } from '@/components/bi/ui/button';
import { Card, CardContent } from '@/components/bi/ui/card';
import { Input } from '@/components/bi/ui/input';
import { Label } from '@/components/bi/ui/label';
import { cn } from '@/lib/utils';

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
    <div className="kalk-form flex flex-col gap-4">
      <section>
        <Card>
          <CardContent className="flex flex-col gap-4 p-4">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="flex min-w-0 flex-col gap-1.5">
                <Label asChild><span>Skenario tersimpan</span></Label>
                <select value={aktifId ?? ''} onChange={(e) => { const s = daftar.find((x) => x.id === Number(e.target.value)); if (s) buka(s); else { setAktifId(null); } }}>
                  <option value="">— Skenario baru —</option>
                  {daftar.map((s) => <option key={s.id} value={s.id}>{s.nama}</option>)}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1.5">
                <Label asChild><span>Nama</span></Label>
                <Input type="text" maxLength={80} value={input.nama} onChange={(e) => ubah((i) => { i.nama = e.target.value; })} />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" disabled={sibuk} onClick={() => simpan(false)}>Simpan</Button>
              <Button type="button" size="sm" variant="outline" disabled={sibuk} onClick={() => simpan(true)}>Simpan sebagai baru</Button>
              {aktifId !== null && <Button type="button" size="sm" variant="destructive" disabled={sibuk} onClick={hapus}>Hapus</Button>}
              <span className="ml-auto flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => dariTemplate('kosong')}>Template: Kosong</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => dariTemplate('reposisi_kost')}>Template: Reposisi kost premium</Button>
                <Button type="button" size="sm" variant="outline" disabled={sibuk || !operasional} title={operasional ? '' : 'Pilih lokasi operasional (Properti A) di filter'} onClick={isiAngkaAwal}>Isi angka awal dari data</Button>
              </span>
            </div>
            <p role="status" className={cn('min-h-4 text-xs', pesan?.ok ? 'text-success' : 'text-destructive')}>{pesan?.teks ?? ' '}</p>
          </CardContent>
        </Card>
      </section>

      <FormInput input={input} ubah={ubah} spek={spek} setSpek={(s) => { setSpek(s); setHasilServer(null); setHasilMc(null); }} />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold">Hasil</h2>
          <Button type="button" size="sm" variant="outline" disabled={sibuk || spek.length === 0} onClick={simulasi}>Jalankan simulasi</Button>
          {hasilServer && !hasilMc && <span className="text-xs text-muted-foreground">dihitung server</span>}
        </div>
        <HasilKelayakan hasil={tampil} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Bandingkan skenario tersimpan</h2>
        <BandingSkenario daftar={daftar} />
      </section>
    </div>
  );
}
