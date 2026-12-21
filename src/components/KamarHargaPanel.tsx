'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleAlert, LoaderCircle, Plus, Save, Trash2 } from 'lucide-react';
import Bagian from '@/components/Bagian';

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
  ukuran: string;
  kasur: string;
  spesifikasi: string[];
  catatan: string | null;
}

/** Field teks tipe (di luar tarif), sebagai string form. Spesifikasi dipisah koma. */
interface MetaForm {
  nama: string;
  fasilitas: string;
  ukuran: string;
  kasur: string;
  spesifikasi: string;
  catatan: string;
}

const metaKosong: MetaForm = {
  nama: '', fasilitas: '', ukuran: '', kasur: '', spesifikasi: '', catatan: ''
};

const metaDariRow = (r: TipeRow): MetaForm => ({
  nama: r.nama,
  fasilitas: r.fasilitas ?? '',
  ukuran: r.ukuran,
  kasur: r.kasur,
  spesifikasi: r.spesifikasi.join(', '),
  catatan: r.catatan ?? ''
});

const bodyMeta = (m: MetaForm) => ({
  nama: m.nama,
  fasilitas: m.fasilitas,
  ukuran: m.ukuran,
  kasur: m.kasur,
  spesifikasi: m.spesifikasi,
  catatan: m.catatan
});

/** Kolom DB ← field form. Urutan = urutan tampil. */
const TIER: { key: keyof TipeRow; kolom: string; label: string; bulan: number }[] = [
  { key: 'hargaBulan', kolom: 'harga_bulan', label: '1 bulan', bulan: 1 },
  { key: 'harga2bulan', kolom: 'harga_2bulan', label: '2 bulan', bulan: 2 },
  { key: 'harga3bulan', kolom: 'harga_3bulan', label: '3 bulan', bulan: 3 },
  { key: 'harga6bulan', kolom: 'harga_6bulan', label: '6 bulan', bulan: 6 },
  { key: 'harga9bulan', kolom: 'harga_9bulan', label: '9 bulan', bulan: 9 },
  { key: 'hargaTahun', kolom: 'harga_tahun', label: '12 bulan', bulan: 12 }
];

const kolomForm = { display: 'flex', flexDirection: 'column', gap: 4 } as const;
/** Detail kamar, satu field per baris. Label dan urutan mengikuti form Kamar & Harga di landing. */
function FieldDetail({ m, ubah, tipe }: { m: MetaForm; ubah: (k: keyof MetaForm, v: string) => void; tipe: string }) {
  return (
    <>
      <label style={kolomForm}>
        <span className="muted">Nama tipe</span>
        <input type="text" value={m.nama} onChange={(e) => ubah('nama', e.target.value)} aria-label={`Nama tipe ${tipe}`} />
      </label>
      <label style={kolomForm}>
        <span className="muted">Fasilitas</span>
        <input type="text" value={m.fasilitas} onChange={(e) => ubah('fasilitas', e.target.value)} aria-label={`Fasilitas tipe ${tipe}`} />
      </label>
      <label style={kolomForm}>
        <span className="muted">Ukuran (contoh: 3 x 4 m)</span>
        <input type="text" value={m.ukuran} onChange={(e) => ubah('ukuran', e.target.value)} aria-label={`Ukuran ${tipe}`} />
      </label>
      <label style={kolomForm}>
        <span className="muted">Kasur (contoh: Kasur queen 160x200)</span>
        <input type="text" value={m.kasur} onChange={(e) => ubah('kasur', e.target.value)} aria-label={`Kasur ${tipe}`} />
      </label>
      <label style={kolomForm}>
        <span className="muted">Spesifikasi (pisah pakai koma)</span>
        <textarea rows={2} value={m.spesifikasi} onChange={(e) => ubah('spesifikasi', e.target.value)} aria-label={`Spesifikasi ${tipe}`} />
      </label>
      <label style={kolomForm}>
        <span className="muted">Catatan (opsional)</span>
        <input type="text" value={m.catatan} onChange={(e) => ubah('catatan', e.target.value)} aria-label={`Catatan ${tipe}`} />
      </label>
    </>
  );
}

/** Tarif per durasi, satu field per baris. */
function FieldTarif({ nilai, ubah, tipe, perBulan }: { nilai: Record<string, number>; ubah: (kolom: string, v: string) => void; tipe: string; perBulan: boolean }) {
  return (
    <>
      {TIER.map((t) => {
        const total = nilai[t.kolom] ?? 0;
        return (
          <label key={t.kolom} style={kolomForm}>
            <span className="muted">{t.label}</span>
            <input
              type="text"
              inputMode="numeric"
              value={total ? total.toLocaleString('id-ID') : ''}
              onChange={(e) => ubah(t.kolom, e.target.value)}
              aria-label={`Harga ${t.label} tipe ${tipe}`}
            />
            {perBulan && <small className="muted">{total > 0 ? `${rp(Math.round(total / t.bulan))}/bln` : '—'}</small>}
          </label>
        );
      })}
    </>
  );
}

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
  const [draft, setDraft] = useState<Record<number, Record<string, number>>>({});
  const [meta, setMeta] = useState<Record<number, MetaForm>>({});
  const [baru, setBaru] = useState<{ meta: MetaForm; tarif: Record<string, number> }>({
    meta: { ...metaKosong },
    tarif: { ...KOSONG }
  });
  const rowsRef = useRef<TipeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [terbuka, setTerbuka] = useState<Record<string, boolean>>({});
  const buka = (k: string) => !!terbuka[k];
  const ganti = (k: string) => setTerbuka((t) => ({ ...t, [k]: !t[k] }));

  async function load() {
    // Reload setelah aksi berjalan diam-diam: spinner hanya untuk muat pertama.
    setError('');
    try {
      const t = await fetch('/api/ops/admin/tipe-kamar').then((r) => r.json().then((j) => ({ r, j })));
      if (!t.r.ok) throw new Error(t.j.error || 'Gagal memuat tipe kamar.');
      const data = (t.j.data as TipeRow[]).slice().sort((a, b) => a.hargaBulan - b.hargaBulan);
      const kunci = (r: TipeRow) => JSON.stringify({ ...r, jumlahKamar: 0 });
      const lama = new Map(rowsRef.current.map((r) => [r.id, kunci(r)]));
      const ids = new Set(data.map((r) => r.id));
      // Draft/meta dibangun ulang hanya untuk tipe baru atau yang datanya berubah di server.
      const berubahIds = new Set(data.filter((r) => lama.get(r.id) !== kunci(r)).map((r) => r.id));
      rowsRef.current = data;
      setRows(data);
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
        const m: Record<number, MetaForm> = {};
        for (const r of data) {
          m[r.id] = berubahIds.has(r.id) || !m0[r.id] || !ids.has(r.id)
            ? metaDariRow(r)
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
    if (!m) return false;
    const asli = metaDariRow(r);
    return (Object.keys(asli) as (keyof MetaForm)[]).some((k) => m[k] !== asli[k]);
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
        ...bodyMeta(m),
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
        ...bodyMeta(baru.meta),
        ...baru.tarif
      });
      setBaru({ meta: { ...metaKosong }, tarif: { ...KOSONG } });
      return `Tipe ${baru.meta.nama} ditambahkan.`;
    });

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
        const m = meta[r.id] ?? metaDariRow(r);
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

            <Bagian judul="Detail kamar" buka={buka(`detail-${r.id}`)} ganti={() => ganti(`detail-${r.id}`)}>
              <FieldDetail
                m={m}
                tipe={r.nama}
                ubah={(k, v) => setMeta((x) => ({ ...x, [r.id]: { ...m, [k]: v } }))}
              />
              <div className="btn-row">
                <button className="btn" disabled={!metaBerubah(r) || busy === `meta-${r.id}`} onClick={() => simpanMeta(r)}>
                  {busy === `meta-${r.id}` ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Save size={16} aria-hidden />}
                  Simpan detail tipe
                </button>
                <button
                  className="btn-plain"
                  disabled={busy === `hapus-${r.id}`}
                  onClick={() => window.confirm(`Hapus tipe ${r.nama}?`) && hapus(r)}
                >
                  <Trash2 size={16} aria-hidden /> Hapus tipe
                </button>
              </div>
            </Bagian>

            <Bagian judul="Harga" buka={buka(`harga-${r.id}`)} ganti={() => ganti(`harga-${r.id}`)}>
              <FieldTarif nilai={d} ubah={(kolom, v) => ubah(r.id, kolom, v)} tipe={r.nama} perBulan />
              <div className="btn-row">
                <button className="btn" disabled={!dirty || busy === `harga-${r.id}`} onClick={() => simpan(r)}>
                  {busy === `harga-${r.id}` ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Save size={16} aria-hidden />}
                  {busy === `harga-${r.id}` ? 'Menyimpan…' : dirty ? 'Simpan harga' : 'Belum ada perubahan'}
                </button>
              </div>
            </Bagian>
          </section>
        );
      })}

      <section className="card" style={{ marginTop: 14 }}>
        <h2 style={{ fontSize: '1.0625rem' }}>Tambah tipe baru</h2>
        <Bagian judul="Detail kamar" buka={buka('detail-baru')} ganti={() => ganti('detail-baru')}>
          <FieldDetail
            m={baru.meta}
            tipe="baru"
            ubah={(k, v) => setBaru((b) => ({ ...b, meta: { ...b.meta, [k]: v } }))}
          />
        </Bagian>
        <Bagian judul="Harga" buka={buka('harga-baru')} ganti={() => ganti('harga-baru')}>
          <FieldTarif
            nilai={baru.tarif}
            ubah={(kolom, v) => setBaru((b) => ({ ...b, tarif: { ...b.tarif, [kolom]: angka(v) } }))}
            tipe="baru"
            perBulan={false}
          />
        </Bagian>
        <div className="btn-row" style={{ marginTop: 12 }}>
          <button className="btn" disabled={busy === 'tambah'} onClick={tambah}>
            {busy === 'tambah' ? <LoaderCircle size={16} className="spin" aria-hidden /> : <Plus size={16} aria-hidden />}
            Tambah tipe
          </button>
        </div>
      </section>
    </>
  );
}
