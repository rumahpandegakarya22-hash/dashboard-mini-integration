'use client';

import type { InputKelayakan, NamaSkenario } from '@/lib/bi/kelayakan/tipe';
import type { SpekVariabel } from '@/lib/bi/kelayakan/monte-carlo';

type Ubah = (f: (i: InputKelayakan) => void) => void;

function Angka({ label, value, onChange, step = 1, min }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number }) {
  return (
    <label className="kalk-field">
      <span className="kalk-field__label">{label}</span>
      <input type="number" inputMode="decimal" step={step} min={min} value={Number.isFinite(value) ? value : 0} onChange={(e) => onChange(Number(e.target.value) || 0)} />
    </label>
  );
}
function Teks({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="kalk-field">
      <span className="kalk-field__label">{label}</span>
      <input type="text" maxLength={80} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const baris = { display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 8 } as const;
const MAKS = 50;

function Daftar<T>({ judul, items, kosong, tambah, hapus, render }: { judul: string; items: T[]; kosong: T; tambah: (x: T) => void; hapus: (i: number) => void; render: (x: T, i: number) => React.ReactNode }) {
  return (
    <fieldset style={{ border: '1px solid var(--border, rgba(128,128,128,.3))', borderRadius: 8, padding: 12, marginBottom: 12 }}>
      <legend>{judul}</legend>
      {items.map((x, i) => (
        <div key={i} style={baris}>
          {render(x, i)}
          <button type="button" className="kalk-btn ghost" onClick={() => hapus(i)} aria-label={`Hapus ${judul} ${i + 1}`}>Hapus</button>
        </div>
      ))}
      <button type="button" className="kalk-btn ghost" disabled={items.length >= MAKS} onClick={() => tambah(structuredClone(kosong))}>+ Tambah</button>
    </fieldset>
  );
}

export default function FormInput({ input, ubah, spek, setSpek }: { input: InputKelayakan; ubah: Ubah; spek: SpekVariabel[]; setSpek: (s: SpekVariabel[]) => void }) {
  const NAMA_SK: NamaSkenario[] = ['optimistis', 'dasar', 'pesimistis'];
  return (
    <div>
      <fieldset style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
        <div style={baris}>
          <Angka label="Horizon (bulan)" value={input.horizonBulan} min={1} onChange={(v) => ubah((i) => { i.horizonBulan = v; })} />
          <Angka label="Diskonto tahunan (%)" value={input.diskontoTahunanPct} step={0.5} onChange={(v) => ubah((i) => { i.diskontoTahunanPct = v; })} />
          <Angka label="Pajak (% dari laba positif)" value={input.pajakPersen} step={0.5} onChange={(v) => ubah((i) => { i.pajakPersen = v; })} />
          <Angka label="Nilai residu (Rp)" value={input.nilaiResidu} onChange={(v) => ubah((i) => { i.nilaiResidu = v; })} />
        </div>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>Diskonto 12% hanya angka awal: ganti sesuai biaya modal Anda.</p>
      </fieldset>

      <Daftar judul="Modal awal" items={input.modal} kosong={{ nama: '', nominal: 0, bulan: 0 }}
        tambah={(x) => ubah((i) => { i.modal.push(x); })} hapus={(k) => ubah((i) => { i.modal.splice(k, 1); })}
        render={(x, k) => (<>
          <Teks label="Nama" value={x.nama} onChange={(v) => ubah((i) => { i.modal[k].nama = v; })} />
          <Angka label="Nominal (Rp)" value={x.nominal} onChange={(v) => ubah((i) => { i.modal[k].nominal = v; })} />
          <Angka label="Bulan keluar" value={x.bulan} min={0} onChange={(v) => ubah((i) => { i.modal[k].bulan = v; })} />
        </>)} />

      <Daftar judul="Pendapatan" items={input.pendapatan} kosong={{ nama: '', nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, rampUpBulan: 0 }}
        tambah={(x) => ubah((i) => { i.pendapatan.push(x); })} hapus={(k) => ubah((i) => { i.pendapatan.splice(k, 1); })}
        render={(x, k) => (<>
          <Teks label="Nama" value={x.nama} onChange={(v) => ubah((i) => { i.pendapatan[k].nama = v; })} />
          <Angka label="Per bulan (Rp)" value={x.nilaiBulanan} onChange={(v) => ubah((i) => { i.pendapatan[k].nilaiBulanan = v; })} />
          <Angka label="Tumbuh/tahun (%)" value={x.pertumbuhanTahunanPct} step={0.5} onChange={(v) => ubah((i) => { i.pendapatan[k].pertumbuhanTahunanPct = v; })} />
          <Angka label="Mulai bulan" value={x.mulaiBulan} min={0} onChange={(v) => ubah((i) => { i.pendapatan[k].mulaiBulan = v; })} />
          <Angka label="Ramp-up (bulan)" value={x.rampUpBulan} min={0} onChange={(v) => ubah((i) => { i.pendapatan[k].rampUpBulan = v; })} />
        </>)} />

      <Daftar judul="Biaya" items={input.biaya} kosong={{ nama: '', nilaiBulanan: 0, pertumbuhanTahunanPct: 0, mulaiBulan: 1, persenPendapatan: 0 }}
        tambah={(x) => ubah((i) => { i.biaya.push(x); })} hapus={(k) => ubah((i) => { i.biaya.splice(k, 1); })}
        render={(x, k) => (<>
          <Teks label="Nama" value={x.nama} onChange={(v) => ubah((i) => { i.biaya[k].nama = v; })} />
          <Angka label="Per bulan (Rp)" value={x.nilaiBulanan} onChange={(v) => ubah((i) => { i.biaya[k].nilaiBulanan = v; })} />
          <Angka label="Tumbuh/tahun (%)" value={x.pertumbuhanTahunanPct} step={0.5} onChange={(v) => ubah((i) => { i.biaya[k].pertumbuhanTahunanPct = v; })} />
          <Angka label="Mulai bulan" value={x.mulaiBulan} min={0} onChange={(v) => ubah((i) => { i.biaya[k].mulaiBulan = v; })} />
          <Angka label="% dari pendapatan" value={x.persenPendapatan} step={0.5} onChange={(v) => ubah((i) => { i.biaya[k].persenPendapatan = v; })} />
        </>)} />

      <fieldset style={{ border: '1px solid var(--border, rgba(128,128,128,.3))', borderRadius: 8, padding: 12, marginBottom: 12 }}>
        <legend>Tiga skenario (faktor pengali)</legend>
        {NAMA_SK.map((n) => (
          <div key={n} style={baris}>
            <strong style={{ minWidth: 90, textTransform: 'capitalize' }}>{n}</strong>
            <Angka label="Pendapatan ×" step={0.05} value={input.skenario[n].pendapatanX} onChange={(v) => ubah((i) => { i.skenario[n].pendapatanX = v; })} />
            <Angka label="Biaya ×" step={0.05} value={input.skenario[n].biayaX} onChange={(v) => ubah((i) => { i.skenario[n].biayaX = v; })} />
            <Angka label="Modal ×" step={0.05} value={input.skenario[n].modalX} onChange={(v) => ubah((i) => { i.skenario[n].modalX = v; })} />
            <Angka label="Geser mulai (bln)" value={input.skenario[n].geserMulaiBulan} onChange={(v) => ubah((i) => { i.skenario[n].geserMulaiBulan = Math.round(v); })} />
          </div>
        ))}
      </fieldset>

      <Daftar judul="Simulasi Monte Carlo (opsional)" items={spek} kosong={{ variabel: 'pendapatanX', jenis: 'segitiga', min: 0.8, mode: 1, maks: 1.2 } as SpekVariabel}
        tambah={(x) => setSpek([...spek, x].slice(0, 4))} hapus={(k) => setSpek(spek.filter((_, j) => j !== k))}
        render={(x, k) => {
          const set = (p: Partial<SpekVariabel>) => setSpek(spek.map((s, j) => (j === k ? { ...s, ...p } : s)));
          return (<>
            <label className="kalk-field"><span className="kalk-field__label">Variabel</span>
              <select value={x.variabel} onChange={(e) => set({ variabel: e.target.value as SpekVariabel['variabel'] })}>
                <option value="pendapatanX">Pendapatan ×</option><option value="biayaX">Biaya ×</option><option value="modalX">Modal ×</option><option value="geserMulaiBulan">Geser mulai (bln)</option>
              </select></label>
            <label className="kalk-field"><span className="kalk-field__label">Sebaran</span>
              <select value={x.jenis} onChange={(e) => set({ jenis: e.target.value as SpekVariabel['jenis'] })}><option value="segitiga">Segitiga</option><option value="seragam">Seragam</option></select></label>
            <Angka label="Min" step={0.05} value={x.min} onChange={(v) => set({ min: v })} />
            <Angka label="Paling mungkin" step={0.05} value={x.mode} onChange={(v) => set({ mode: v })} />
            <Angka label="Maks" step={0.05} value={x.maks} onChange={(v) => set({ maks: v })} />
          </>);
        }} />
    </div>
  );
}
