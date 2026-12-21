'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleAlert, LoaderCircle, Save } from 'lucide-react';
import { ringkasRentang } from '@/lib/tipe-kamar/susun';

interface Tipe {
  id: number;
  nama: string;
}

interface KamarRow {
  noKamar: number;
  tipeId: number | null;
}

const HUES = [265, 175, 25, 330, 120, 200, 50, 0];
const hue = (id: number) => HUES[(id - 1) % HUES.length];
const gayaTipe = (t: number | null) =>
  t == null
    ? { background: 'transparent', border: '1px dashed rgba(150,150,150,0.7)' }
    : { background: `hsl(${hue(t)} 65% 50% / 0.22)`, border: `1px solid hsl(${hue(t)} 65% 55% / 0.55)` };

async function ambil(url: string) {
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Gagal memuat data.');
  return json.data;
}

/** Atur tipe tiap nomor kamar: pilih tipe lalu klik/seret di nomor kamar, simpan sekaligus. */
export default function TipeKamarPanel() {
  const [tipe, setTipe] = useState<Tipe[]>([]);
  const [kamar, setKamar] = useState<KamarRow[]>([]);
  // Hanya selisih terhadap data server: nomor kamar -> tipe baru (null = kosongkan).
  const [ubah, setUbah] = useState<Record<number, number | null>>({});
  const [pilihKuas, setPilihKuas] = useState<number | 'kosong' | undefined>();
  const [saring, setSaring] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const tekan = useRef(false);
  const terakhir = useRef<number | null>(null);

  async function muat() {
    setError('');
    try {
      const [t, k] = await Promise.all([ambil('/api/ops/admin/tipe-kamar'), ambil('/api/ops/admin/kamar-tipe')]);
      setTipe(t);
      setKamar(k);
      setUbah((u) =>
        Object.fromEntries(
          Object.entries(u).filter(([no, v]) => (k as KamarRow[]).some((x) => x.noKamar === Number(no) && x.tipeId !== v))
        )
      );
    } catch (e: any) {
      setError(e.message || 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    muat();
    const lepas = () => {
      tekan.current = false;
    };
    window.addEventListener('pointerup', lepas);
    return () => window.removeEventListener('pointerup', lepas);
  }, []);

  const kuas = pilihKuas ?? tipe[0]?.id ?? 'kosong';
  const tipeKamar = (k: KamarRow) => (k.noKamar in ubah ? ubah[k.noKamar] : k.tipeId);

  function cat(no: number) {
    const nilai = kuas === 'kosong' ? null : kuas;
    const asli = kamar.find((k) => k.noKamar === no)?.tipeId ?? null;
    setUbah((u) => {
      const n = { ...u };
      if (nilai === asli) delete n[no];
      else n[no] = nilai;
      return n;
    });
    setOk('');
  }

  function catRentang(a: number, b: number) {
    const ia = kamar.findIndex((k) => k.noKamar === a);
    const ib = kamar.findIndex((k) => k.noKamar === b);
    for (let i = Math.min(ia, ib); i <= Math.max(ia, ib); i++) cat(kamar[i].noKamar);
  }

  async function simpan() {
    const perubahan = Object.entries(ubah).map(([no, tipeId]) => ({ noKamar: Number(no), tipeId }));
    setBusy(true);
    setError('');
    setOk('');
    try {
      const res = await fetch('/api/ops/admin/kamar-tipe', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ perubahan })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.');
      setUbah({});
      setOk(`${perubahan.length} kamar diperbarui.`);
      await muat();
    } catch (e: any) {
      setError(e.message || 'Gagal menyimpan.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <p className="muted">
        <LoaderCircle size={16} className="spin" aria-hidden /> Memuat kamar…
      </p>
    );
  }

  const jumlahUbah = Object.keys(ubah).length;
  const belum = kamar.filter((k) => tipeKamar(k) == null);
  const tampil = saring ? belum : kamar;

  return (
    <>
      {error && (
        <p className="error">
          <CircleAlert size={16} aria-hidden /> {error}
        </p>
      )}
      {ok && <p className="muted">{ok}</p>}

      <section className="card" style={{ marginTop: 14 }}>
        <h2 style={{ fontSize: '1.0625rem' }}>
          {kamar.length - belum.length} dari {kamar.length} kamar sudah bertipe
          {belum.length ? ` · ${belum.length} belum` : ''}
        </h2>
        <p className="muted" style={{ marginTop: 4 }}>
          Pilih tipe, lalu klik atau seret di nomor kamar. Shift+klik mengecat rentang.
        </p>

        <div role="radiogroup" aria-label="Tipe untuk mengecat" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {[...tipe.map((t) => ({ id: t.id as number | 'kosong', nama: t.nama })), { id: 'kosong' as const, nama: 'Kosongkan' }].map((t) => (
            <button
              key={String(t.id)}
              type="button"
              role="radio"
              aria-checked={kuas === t.id}
              onClick={() => setPilihKuas(t.id)}
              style={{
                ...gayaTipe(t.id === 'kosong' ? null : t.id),
                color: 'inherit',
                padding: '6px 12px',
                borderRadius: 8,
                cursor: 'pointer',
                outline: kuas === t.id ? '2px solid #4da3ff' : 'none'
              }}
            >
              {t.nama}
            </button>
          ))}
        </div>

        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(54px, 1fr))', gap: 6, marginTop: 12, touchAction: 'none', userSelect: 'none' }}
          onPointerMove={(e) => {
            if (!tekan.current) return;
            const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-no]');
            if (el) cat(Number(el.getAttribute('data-no')));
          }}
        >
          {tampil.map((k) => (
            <button
              key={k.noKamar}
              type="button"
              data-no={k.noKamar}
              aria-label={`Kamar ${k.noKamar}`}
              disabled={busy}
              onPointerDown={(e) => {
                e.preventDefault();
                if (e.shiftKey && terakhir.current !== null) catRentang(terakhir.current, k.noKamar);
                else cat(k.noKamar);
                terakhir.current = k.noKamar;
                tekan.current = true;
              }}
              onClick={(e) => {
                if (e.detail === 0) {
                  cat(k.noKamar);
                  terakhir.current = k.noKamar;
                }
              }}
              style={{
                ...gayaTipe(tipeKamar(k)),
                color: 'inherit',
                height: 34,
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                outline: k.noKamar in ubah ? '2px solid #4da3ff' : 'none'
              }}
            >
              {k.noKamar}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 14 }}>
          {tipe.map((t) => {
            const milik = kamar.filter((k) => tipeKamar(k) === t.id).map((k) => k.noKamar);
            return (
              <div key={t.id} style={{ display: 'flex', gap: 8, fontSize: 13 }}>
                <b style={{ minWidth: 70 }}>{t.nama}</b>
                <span className="muted" style={{ minWidth: 70 }}>{milik.length} kamar</span>
                <span>{ringkasRentang(milik) || '—'}</span>
              </div>
            );
          })}
          <div style={{ display: 'flex', gap: 8, fontSize: 13 }}>
            <b style={{ minWidth: 70 }}>Belum</b>
            <span className="muted" style={{ minWidth: 70 }}>{belum.length} kamar</span>
            <span>{ringkasRentang(belum.map((k) => k.noKamar)) || '—'}</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={saring} onChange={(e) => setSaring(e.target.checked)} style={{ width: 'auto' }} />
            Hanya yang belum bertipe
          </label>
          <span className="muted" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
            {jumlahUbah ? `${jumlahUbah} perubahan belum disimpan` : 'Belum ada perubahan'}
          </span>
          <div style={{ display: 'flex', gap: 10, marginLeft: 'auto' }}>
            <button className="btn-plain" disabled={!jumlahUbah || busy} onClick={() => setUbah({})}>
              Batal
            </button>
            <button className="btn" disabled={!jumlahUbah || busy} onClick={simpan}>
              {busy ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Save size={16} aria-hidden />}
              Simpan
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
