'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleAlert, LoaderCircle, Plus, Save, Trash2 } from 'lucide-react';

interface TipeRow {
  id: number;
  nama: string;
  jumlahKamar: number;
  luasM2: number | null;
  fasilitas: string | null;
  hargaBulan: number;
  harga2bulan: number;
  harga3bulan: number;
  harga6bulan: number;
  harga9bulan: number;
  hargaTahun: number;
}

interface KamarRow {
  noKamar: number;
  tipeId: number | null;
}

/** Kolom DB ← field form. Urutan = urutan tampil. */
const TIER: { key: keyof TipeRow; kolom: string; label: string; bulan: number }[] = [
  { key: 'hargaBulan', kolom: 'harga_bulan', label: '1 bulan', bulan: 1 },
  { key: 'harga2bulan', kolom: 'harga_2bulan', label: '2 bulan', bulan: 2 },
  { key: 'harga3bulan', kolom: 'harga_3bulan', label: '3 bulan', bulan: 3 },
  { key: 'harga6bulan', kolom: 'harga_6bulan', label: '6 bulan', bulan: 6 },
  { key: 'harga9bulan', kolom: 'harga_9bulan', label: '9 bulan', bulan: 9 },
  { key: 'hargaTahun', kolom: 'harga_tahun', label: '12 bulan', bulan: 12 }
];

const rp = (n: number) => 'Rp' + (Number.isFinite(n) ? n : 0).toLocaleString('id-ID');
const angka = (v: string) => Math.round(Number(String(v).replace(/[^0-9]/g, ''))) || 0;

const KOSONG: Record<string, number> = Object.fromEntries(TIER.map((t) => [t.kolom, 0]));

async function kirim(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Permintaan gagal.');
  return json;
}

export default function KamarHargaPanel() {
  const [rows, setRows] = useState<TipeRow[]>([]);
  const [kamar, setKamar] = useState<KamarRow[]>([]);
  const [draft, setDraft] = useState<Record<number, Record<string, number>>>({});
  const [meta, setMeta] = useState<Record<number, { nama: string; fasilitas: string }>>({});
  const [baru, setBaru] = useState({ nama: '', fasilitas: '', tarif: { ...KOSONG } });
  const rowsRef = useRef<TipeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  async function load() {
    // Reload setelah aksi berjalan diam-diam: spinner hanya untuk muat pertama.
    setError('');
    try {
      const [t, k] = await Promise.all([
        fetch('/api/ops/admin/tipe-kamar').then((r) => r.json().then((j) => ({ r, j }))),
        fetch('/api/ops/admin/kamar-tipe').then((r) => r.json().then((j) => ({ r, j })))
      ]);
      if (!t.r.ok) throw new Error(t.j.error || 'Gagal memuat tipe kamar.');
      if (!k.r.ok) throw new Error(k.j.error || 'Gagal memuat daftar kamar.');
      const data = (t.j.data as TipeRow[]).slice().sort((a, b) => a.hargaBulan - b.hargaBulan);
      const kunci = (r: TipeRow) => JSON.stringify({ ...r, jumlahKamar: 0 });
      const lama = new Map(rowsRef.current.map((r) => [r.id, kunci(r)]));
      const ids = new Set(data.map((r) => r.id));
      // Draft/meta dibangun ulang hanya untuk tipe baru atau yang datanya berubah di server.
      const berubahIds = new Set(data.filter((r) => lama.get(r.id) !== kunci(r)).map((r) => r.id));
      rowsRef.current = data;
      setRows(data);
      setKamar(k.j.data);
      setDraft((d0) => {
        const d: Record<number, Record<string, number>> = {};
        for (const r of data) {
          d[r.id] = berubahIds.has(r.id) || !d0[r.id]
            ? Object.fromEntries(TIER.map((x) => [x.kolom, r[x.key] as number]))
            : d0[r.id];
        }
        return d;
      });
      setMeta((m0) => {
        const m: Record<number, { nama: string; fasilitas: string }> = {};
        for (const r of data) {
          m[r.id] = berubahIds.has(r.id) || !m0[r.id] || !ids.has(r.id)
            ? { nama: r.nama, fasilitas: r.fasilitas ?? '' }
            : m0[r.id];
        }
        return m;
      });
    } catch (e: any) {
      setError(e.message || 'Gagal memuat tipe kamar.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function ubah(id: number, kolom: string, nilai: string) {
    setDraft((d) => ({ ...d, [id]: { ...d[id], [kolom]: angka(nilai) } }));
    setOk('');
  }

  function berubah(r: TipeRow): boolean {
    const d = draft[r.id];
    if (!d) return false;
    return TIER.some((t) => d[t.kolom] !== (r[t.key] as number));
  }

  function metaBerubah(r: TipeRow): boolean {
    const m = meta[r.id];
    return !!m && (m.nama !== r.nama || m.fasilitas !== (r.fasilitas ?? ''));
  }

  async function jalankan(kunci: string, fn: () => Promise<string>) {
    setBusy(kunci);
    setError('');
    setOk('');
    try {
      setOk(await fn());
      await load();
    } catch (e: any) {
      setError(e.message || 'Gagal menyimpan.');
    } finally {
      setBusy(null);
    }
  }

  const simpan = (r: TipeRow) =>
    jalankan(`harga-${r.id}`, async () => {
      const json = await kirim('/api/ops/admin/kamar', 'PATCH', { tipeId: r.id, ...draft[r.id] });
      return `Harga ${r.nama} tersimpan — ${json.kamarTerdampak} kamar diperbarui. DP jadi ${rp(json.dp)}.`;
    });

  const simpanMeta = (r: TipeRow) =>
    jalankan(`meta-${r.id}`, async () => {
      const m = meta[r.id];
      const tarif = Object.fromEntries(TIER.map((t) => [t.kolom, r[t.key] as number]));
      await kirim('/api/ops/admin/tipe-kamar', 'PATCH', {
        id: r.id,
        nama: m.nama,
        fasilitas: m.fasilitas,
        luas_m2: r.luasM2,
        ...tarif
      });
      return `Tipe ${m.nama} diperbarui.`;
    });

  const hapus = (r: TipeRow) =>
    jalankan(`hapus-${r.id}`, async () => {
      await kirim(`/api/ops/admin/tipe-kamar?id=${r.id}`, 'DELETE');
      return `Tipe ${r.nama} dihapus.`;
    });

  const tambah = () =>
    jalankan('tambah', async () => {
      await kirim('/api/ops/admin/tipe-kamar', 'POST', {
        nama: baru.nama,
        fasilitas: baru.fasilitas,
        ...baru.tarif
      });
      setBaru({ nama: '', fasilitas: '', tarif: { ...KOSONG } });
      return `Tipe ${baru.nama} ditambahkan.`;
    });

  async function pilihTipe(noKamar: number, nilai: string) {
    const tipeId = nilai === '' ? null : Number(nilai);
    setBusy(`kamar-${noKamar}`);
    setError('');
    setOk('');
    try {
      await kirim('/api/ops/admin/kamar-tipe', 'PATCH', { noKamar, tipeId });
      setOk(`Kamar ${noKamar} diatur ke ${tipeId === null ? 'tanpa tipe' : rows.find((r) => r.id === tipeId)?.nama}.`);
      await load();
    } catch (e: any) {
      setError(e.message || 'Gagal menyimpan.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <p className="muted">
        <LoaderCircle size={16} className="spin" aria-hidden /> Memuat tipe kamar…
      </p>
    );
  }

  return (
    <>
      {error && (
        <p className="error">
          <CircleAlert size={16} aria-hidden /> {error}
        </p>
      )}
      {ok && <p className="muted">{ok}</p>}

      <div className="card">
        <p className="muted" style={{ marginBottom: 4 }}>
          Harga berlaku <b>per tipe kamar</b>.
          Angka yang dimasukkan adalah <b>total untuk seluruh durasi</b>, bukan per bulan.
        </p>
        <p className="muted">
          <b>DP otomatis 50%</b> dari tarif 1 bulan.
        </p>
      </div>

      {rows.map((r) => {
        const d = draft[r.id] ?? {};
        const m = meta[r.id] ?? { nama: r.nama, fasilitas: r.fasilitas ?? '' };
        const dpBaru = Math.round((d.harga_bulan ?? 0) / 2);
        const dpLama = Math.round(r.hargaBulan / 2);
        const dirty = berubah(r);
        return (
          <section className="card" key={r.id} style={{ marginTop: 14 }}>
            <div className="page-head" style={{ margin: 0, gap: 10 }}>
              <div>
                <h2 style={{ fontSize: '1.0625rem' }}>{r.nama}</h2>
                <p className="page-head-sub">
                  {r.jumlahKamar} kamar · DP saat ini {rp(dpLama)}
                  {dpBaru !== dpLama && <> → <b>{rp(dpBaru)}</b></>}
                </p>
              </div>
            </div>

            <div className="module-grid" style={{ marginTop: 12 }}>
              {TIER.map((t) => {
                const total = d[t.kolom] ?? 0;
                return (
                  <label key={t.kolom} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="muted">{t.label}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={total ? total.toLocaleString('id-ID') : ''}
                      onChange={(e) => ubah(r.id, t.kolom, e.target.value)}
                      aria-label={`Harga ${t.label} tipe ${r.nama}`}
                    />
                    <small className="muted">
                      {total > 0 ? `${rp(Math.round(total / t.bulan))}/bln` : '—'}
                    </small>
                  </label>
                );
              })}
            </div>

            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="btn" disabled={!dirty || busy === `harga-${r.id}`} onClick={() => simpan(r)}>
                {busy === `harga-${r.id}` ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Save size={16} aria-hidden />}
                {busy === `harga-${r.id}` ? 'Menyimpan…' : dirty ? 'Simpan harga' : 'Belum ada perubahan'}
              </button>
            </div>

            <div className="module-grid" style={{ marginTop: 16 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="muted">Nama tipe</span>
                <input
                  type="text"
                  value={m.nama}
                  onChange={(e) => setMeta((x) => ({ ...x, [r.id]: { ...m, nama: e.target.value } }))}
                  aria-label={`Nama tipe ${r.nama}`}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="muted">Fasilitas</span>
                <input
                  type="text"
                  value={m.fasilitas}
                  onChange={(e) => setMeta((x) => ({ ...x, [r.id]: { ...m, fasilitas: e.target.value } }))}
                  aria-label={`Fasilitas tipe ${r.nama}`}
                />
              </label>
            </div>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="btn" disabled={!metaBerubah(r) || busy === `meta-${r.id}`} onClick={() => simpanMeta(r)}>
                {busy === `meta-${r.id}` ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Save size={16} aria-hidden />}
                Simpan nama &amp; fasilitas
              </button>
              <button
                className="btn-plain"
                disabled={busy === `hapus-${r.id}`}
                onClick={() => window.confirm(`Hapus tipe ${r.nama}?`) && hapus(r)}
              >
                <Trash2 size={16} aria-hidden /> Hapus tipe
              </button>
            </div>
          </section>
        );
      })}

      <section className="card" style={{ marginTop: 14 }}>
        <h2 style={{ fontSize: '1.0625rem' }}>Tambah tipe baru</h2>
        <div className="module-grid" style={{ marginTop: 12 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="muted">Nama tipe</span>
            <input
              type="text"
              value={baru.nama}
              onChange={(e) => setBaru((b) => ({ ...b, nama: e.target.value }))}
              aria-label="Nama tipe baru"
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="muted">Fasilitas</span>
            <input
              type="text"
              value={baru.fasilitas}
              onChange={(e) => setBaru((b) => ({ ...b, fasilitas: e.target.value }))}
              aria-label="Fasilitas tipe baru"
            />
          </label>
          {TIER.map((t) => (
            <label key={t.kolom} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="muted">{t.label}</span>
              <input
                type="text"
                inputMode="numeric"
                value={baru.tarif[t.kolom] ? baru.tarif[t.kolom].toLocaleString('id-ID') : ''}
                onChange={(e) =>
                  setBaru((b) => ({ ...b, tarif: { ...b.tarif, [t.kolom]: angka(e.target.value) } }))
                }
                aria-label={`Harga ${t.label} tipe baru`}
              />
            </label>
          ))}
        </div>
        <div className="btn-row" style={{ marginTop: 12 }}>
          <button className="btn" disabled={busy === 'tambah'} onClick={tambah}>
            {busy === 'tambah' ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Plus size={16} aria-hidden />}
            Tambah tipe
          </button>
        </div>
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <h2 style={{ fontSize: '1.0625rem' }}>Tipe tiap kamar</h2>
        <div className="module-grid" style={{ marginTop: 12 }}>
          {kamar.map((k) => (
            <label key={k.noKamar} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="muted">Kamar {k.noKamar}</span>
              <select
                value={k.tipeId ?? ''}
                disabled={busy === `kamar-${k.noKamar}`}
                onChange={(e) => pilihTipe(k.noKamar, e.target.value)}
                aria-label={`Tipe kamar ${k.noKamar}`}
              >
                <option value="">— Tanpa tipe —</option>
                {rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nama}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>
    </>
  );
}
