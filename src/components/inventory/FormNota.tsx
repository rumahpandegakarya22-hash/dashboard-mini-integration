'use client';

import { useState } from 'react';
import Lampiran from '@/components/keuangan/Lampiran';
import { minta } from '@/components/keuangan/KeuanganPanel';
import { GlassDateField } from '@/components/ui/GlassCalendar';
import { rupiah } from '@/lib/akuntansi/jenis';
import { hariIniIso } from '@/lib/format-tanggal';

export interface DataNota {
  bukuBaru: boolean;
  materials?: { id: number; name: string; unit: string }[];
  alat?: { id: number; nama: string }[];
}

interface Baris { kunci: string; pilih: string; nama: string; umur: string; jumlah: string; total: string }

const barisBaru = (): Baris => ({ kunci: crypto.randomUUID(), pilih: '', nama: '', umur: '', jumlah: '', total: '' });
const angka = (s: string) => Number(s.replace(/\D/g, '') || 0);
const berpemisah = (s: string) => (angka(s) ? angka(s).toLocaleString('id-ID') : '');
const desimal = (s: string) => Number(s.replace(',', '.') || 0);
const isian = 'w-full px-4 py-3 rounded-xl glass-input text-sm';

function susun(b: Baris) {
  const total = angka(b.total);
  if (!total) return null;
  if (b.pilih.startsWith('m:')) {
    const jumlah = desimal(b.jumlah);
    return jumlah > 0 ? { materialId: Number(b.pilih.slice(2)), jumlah, total } : null;
  }
  const id = b.pilih.startsWith('a:') ? Number(b.pilih.slice(2)) : undefined;
  const nama = id ? 'alat' : b.pilih === 'baru' ? b.nama.trim() : '';
  const umurBulan = angka(b.umur);
  return nama && umurBulan ? { alat: { id, nama, umurBulan }, jumlah: 1 as const, total } : null;
}

export default function FormNota({ data, onTersimpan }: { data: DataNota; onTersimpan: () => unknown }) {
  const [id, setId] = useState(() => crypto.randomUUID());
  const [tanggal, setTanggal] = useState(hariIniIso);
  const [baris, setBaris] = useState<Baris[]>(() => [barisBaru()]);
  const [totalNota, setTotalNota] = useState('');
  const [lampiranId, setLampiranId] = useState('');
  const [kirim, setKirim] = useState(false);
  const [galat, setGalat] = useState('');
  const [pesan, setPesan] = useState('');

  const materials = data.materials ?? [];
  const alat = data.alat ?? [];
  const nama = [...materials.map((m) => m.name), ...alat.map((a) => a.nama)];
  const mirip = (s: string) => (s.trim().length < 3 ? [] : nama.filter((n) => n.toLowerCase().includes(s.trim().toLowerCase())).slice(0, 3));
  const isi = baris.map(susun);
  const jumlahBaris = baris.reduce((n, b) => n + angka(b.total), 0);
  const siap = isi.every(Boolean) && angka(totalNota) === jumlahBaris && jumlahBaris > 0 && !!lampiranId;
  const ubah = (kunci: string, u: Partial<Baris>) => setBaris((s) => s.map((b) => (b.kunci === kunci ? { ...b, ...u } : b)));

  async function simpan() {
    setKirim(true); setGalat(''); setPesan('');
    try {
      await minta('/api/inventory/nota', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, tanggal, totalNota: angka(totalNota), lampiranId, baris: isi })
      });
      setPesan(`Nota tersimpan (${rupiah(jumlahBaris)}). Lengkapi sumber dananya di menu Keuangan.`);
      setId(crypto.randomUUID()); setBaris([barisBaru()]); setTotalNota(''); setLampiranId('');
      await onTersimpan();
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      setKirim(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void simpan(); }}>
      {galat && <div className="banner error" role="alert"><span>{galat}</span></div>}
      {pesan && <div className="banner info" role="status"><span>{pesan}</span></div>}

      <div>
        <span className="block text-xs font-bold text-taupe-dark uppercase tracking-wider mb-2">Tanggal nota</span>
        <GlassDateField value={tanggal} onChange={(v) => setTanggal(v > hariIniIso() ? hariIniIso() : v)} placeholder="Tanggal nota"
          buttonClassName="flex w-full items-center justify-between gap-2 px-4 py-3 rounded-xl glass-input text-sm" />
      </div>

      {baris.map((b, i) => {
        const bahan = b.pilih.startsWith('m:') ? materials.find((m) => `m:${m.id}` === b.pilih) : undefined;
        const n = i + 1;
        return (
          <fieldset key={b.kunci} className="space-y-2 rounded-2xl border border-sand/70 p-3">
            <legend className="text-xs font-bold text-taupe-dark px-1">Barang {n}</legend>
            <select aria-label={`Barang ${n}`} className={isian} value={b.pilih} onChange={(e) => ubah(b.kunci, { pilih: e.target.value })}>
              <option value="">Pilih barang…</option>
              <optgroup label="Bahan">{materials.map((m) => <option key={m.id} value={`m:${m.id}`}>{m.name} ({m.unit})</option>)}</optgroup>
              {alat.length > 0 && <optgroup label="Alat tanpa harga">{alat.map((a) => <option key={a.id} value={`a:${a.id}`}>{a.nama}</option>)}</optgroup>}
              <option value="baru">+ Alat baru</option>
            </select>
            {b.pilih === 'baru' && (
              <>
                <input aria-label={`Nama alat ${n}`} placeholder="Nama alat" maxLength={100} className={isian} value={b.nama} onChange={(e) => ubah(b.kunci, { nama: e.target.value })} />
                {mirip(b.nama).length > 0 && <p role="alert" className="text-xs text-accent">Nama mirip sudah ada: {mirip(b.nama).join(', ')}. Pastikan ini barang lain.</p>}
              </>
            )}
            {(b.pilih === 'baru' || b.pilih.startsWith('a:')) && (
              <input aria-label={`Umur pakai ${n}`} placeholder="Umur pakai (bulan)" inputMode="numeric" className={isian} value={b.umur} onChange={(e) => ubah(b.kunci, { umur: e.target.value.replace(/\D/g, '') })} />
            )}
            {b.pilih.startsWith('m:') && (
              <input aria-label={`Jumlah ${n}`} placeholder={`Jumlah (${bahan?.unit ?? ''})`} inputMode="decimal" className={isian} value={b.jumlah} onChange={(e) => ubah(b.kunci, { jumlah: e.target.value.replace(/[^\d.,]/g, '') })} />
            )}
            <input aria-label={`Harga total ${n}`} placeholder="Harga total (Rp)" inputMode="numeric" className={isian} value={b.total} onChange={(e) => ubah(b.kunci, { total: berpemisah(e.target.value) })} />
            {bahan && desimal(b.jumlah) > 0 && angka(b.total) > 0 && <p className="text-xs text-taupe-dark">{rupiah(Math.round(angka(b.total) / desimal(b.jumlah)))} per {bahan.unit}</p>}
            {baris.length > 1 && <button type="button" className="text-xs font-semibold text-accent" onClick={() => setBaris((s) => s.filter((x) => x.kunci !== b.kunci))}>Hapus barang {n}</button>}
          </fieldset>
        );
      })}

      <button type="button" className="btn secondary" onClick={() => setBaris((s) => [...s, barisBaru()])}>Tambah barang</button>
      <p className="text-xs text-taupe-dark">Bahan yang belum ada dibuat dulu di halaman Bahan.</p>

      <input aria-label="Total di nota" placeholder="Total yang tertulis di nota (Rp)" inputMode="numeric" className={isian} value={totalNota} onChange={(e) => setTotalNota(berpemisah(e.target.value))} />
      {angka(totalNota) > 0 && angka(totalNota) !== jumlahBaris && <p role="alert" className="text-xs text-accent">Jumlah barang {rupiah(jumlahBaris)}, beda dengan total nota.</p>}

      <Lampiran id="nota-lampiran" value={lampiranId} onChange={setLampiranId} disabled={kirim} />
      {siap && <div className="banner info"><span>{baris.length} barang, total {rupiah(jumlahBaris)}. Stok bertambah, sumber dana diisi Finance.</span></div>}
      <button type="submit" className="btn" disabled={!siap || kirim}>{kirim ? 'Menyimpan…' : 'Simpan nota'}</button>
    </form>
  );
}
