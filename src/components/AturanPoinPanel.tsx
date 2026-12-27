'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CircleAlert, LoaderCircle, Plus, Search, Trash2, X } from 'lucide-react';
import type { Aturan, Parameter, TingkatLengkap } from '@/lib/poin/skema';
import { HALUS, Lipat, rp, Tab, useToast } from '@/components/poin/Bersama';

const API = '/api/ops/admin/aturan-poin';
const KELOMPOK = ['ringan', 'sedang', 'berat'] as const;
const AWALAN = { ringan: 'R', sedang: 'S', berat: 'B' } as const;
const PENANDA = ['nama', 'pelanggaran', 'tanggal', 'poin', 'total', 'sanksi', 'denda'];
const PESAN_AWAL = 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran} ({poin} poin). Total poin aktif {total}. Tindak lanjut: {sanksi}.';

interface Data { aturan: Aturan[]; tangga: TingkatLengkap[]; parameter: Parameter }
type Kelompok = Aturan['kelompok'];
type Mode = 'tidak' | 'satuan' | 'manual';
/** Angka yang diketik disimpan sebagai teks supaya kolom bisa dikosongkan saat mengedit. */
type DrafAturan = Omit<Aturan, 'dendaSatuan' | 'satuan'> & { mode: Mode; nominal: string; satuan: string };
type DrafTingkat = Omit<TingkatLengkap, 'ambang' | 'denda'> & { ambang: string; denda: string };
type Draf = { jenis: 'aturan'; baru: boolean; isi: DrafAturan } | { jenis: 'tingkat'; baru: boolean; isi: DrafTingkat };

const angkaSaja = (s: string) => s.replace(/\D/g, '');
/** Di database, ganti rugi manual disimpan sebagai denda 1 per satuan "rupiah". */
const manual = (a: Aturan) => a.satuan === 'rupiah' && a.dendaSatuan === 1;

function keDrafAturan(a: Aturan): DrafAturan {
  const { dendaSatuan, satuan, ...x } = a;
  const mode: Mode = manual(a) ? 'manual' : dendaSatuan > 0 ? 'satuan' : 'tidak';
  return { ...x, mode, nominal: mode === 'satuan' ? String(dendaSatuan) : '', satuan: mode === 'satuan' ? satuan ?? '' : '' };
}

function keAturan({ mode, nominal, satuan, ...x }: DrafAturan): Aturan {
  return {
    ...x,
    dendaSatuan: mode === 'manual' ? 1 : mode === 'satuan' ? Number(nominal) : 0,
    satuan: mode === 'manual' ? 'rupiah' : mode === 'satuan' ? satuan.trim() : null,
  };
}

const kunciDraf = (d: Draf) => `${d.jenis}-${d.baru ? 'baru' : d.jenis === 'aturan' ? d.isi.kode : d.isi.ambang}`;
const hariWib = (tambah: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() + tambah * 864e5));

function TagAturan({ a, tangga }: { a: Aturan; tangga: TingkatLengkap[] }) {
  const surat = tangga.find((t) => t.ambang === a.suratLangsung);
  return (
    <span className="pn-tags">
      <span className={`pn-tag${a.poin ? ' merah' : ''}`}>{a.poin ? `${a.poin} poin` : 'tanpa poin'}</span>
      {manual(a) ? <span className="pn-tag warn">ganti rugi manual</span>
        : a.dendaSatuan > 0 && <span className="pn-tag warn">{rp(a.dendaSatuan)}/{a.satuan}</span>}
      {surat && <span className="pn-tag">langsung {surat.nama.split(' +')[0]}</span>}
      {a.batasUlang && <span className="pn-tag">usul akhiri: ke-{a.batasUlang}</span>}
      {!a.aktif && <span className="pn-tag">nonaktif</span>}
    </span>
  );
}

export default function AturanPoinPanel({ bisaUbah }: { bisaUbah: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [toast, tampil] = useToast();
  const [tab, setTab] = useState<'aturan' | 'tangga' | 'umum'>('aturan');
  const [cari, setCari] = useState('');
  const [saring, setSaring] = useState<Kelompok | 'semua'>('semua');
  const [terbuka, setTerbuka] = useState<Set<Kelompok>>(() => new Set(['ringan']));
  const [draf, setDraf] = useState<Draf | null>(null);
  const [asal, setAsal] = useState('');
  const [salah, setSalah] = useState<Record<string, string>>({});
  const [ubahan, setUbahan] = useState<Partial<Record<keyof Parameter, string>>>({});
  const panel = useRef<HTMLElement>(null);
  const pesanRef = useRef<HTMLTextAreaElement>(null);

  const kotor = draf !== null && JSON.stringify(draf.isi) !== asal;
  const kunci = draf ? kunciDraf(draf) : null;
  const bolehTinggal = () => !kotor || window.confirm('Perubahan belum disimpan. Buang perubahan?');

  async function kirim(method: 'GET' | 'PUT' | 'DELETE', body?: unknown) {
    setSibuk(true);
    setGalat(null);
    try {
      const res = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memproses.');
      setData(json.data);
      return true;
    } catch (e: unknown) {
      // Isian yang ditolak dibiarkan apa adanya supaya bisa diperbaiki.
      setGalat(e instanceof Error ? e.message : 'Gagal memproses.');
      return false;
    } finally {
      setSibuk(false);
    }
  }

  useEffect(() => {
    kirim('GET');
  }, []);

  function tutup() {
    if (!bolehTinggal()) return;
    setDraf(null);
    setGalat(null);
  }

  useEffect(() => {
    if (!draf) return;
    const tombol = (e: KeyboardEvent) => e.key === 'Escape' && tutup();
    document.addEventListener('keydown', tombol);
    return () => document.removeEventListener('keydown', tombol);
  });

  // Di HP panel edit menutupi layar: kunci gulir halaman dan pindahkan fokus ke panel.
  useEffect(() => {
    if (!kunci || !window.matchMedia('(max-width: 899px)').matches) return;
    const lama = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      document.body.style.overflow = lama;
    };
  }, [kunci]);

  // Di desktop panel mengisi sisa tinggi layar, supaya tombol Simpan selalu terlihat.
  useEffect(() => {
    const pas = () => {
      const e = panel.current;
      if (!e?.parentElement) return;
      const atas = Math.max(16, e.parentElement.getBoundingClientRect().top);
      e.style.maxHeight = window.innerWidth >= 900 ? `${window.innerHeight - atas - 16}px` : '';
    };
    pas();
    window.addEventListener('scroll', pas, { passive: true });
    window.addEventListener('resize', pas);
    return () => {
      window.removeEventListener('scroll', pas);
      window.removeEventListener('resize', pas);
    };
  });

  const banner = galat && !draf && (
    <div className="banner error pn-pesan" role="alert">
      <CircleAlert size={16} />
      <span>{galat}</span>
    </div>
  );

  if (!data) {
    return <div className="pn">{banner || <div className="card"><div className="skeleton" style={{ height: 80 }} aria-busy="true" /></div>}</div>;
  }
  const { aturan, tangga, parameter } = data;

  function buka(d: Draf) {
    if (kunciDraf(d) === kunci || !bolehTinggal()) return;
    setDraf(d);
    setAsal(JSON.stringify(d.isi));
    setSalah({});
    setGalat(null);
  }

  function pindahTab(t: typeof tab) {
    if (t === tab || !bolehTinggal()) return;
    setTab(t);
    setDraf(null);
    setGalat(null);
  }

  const set = (k: string, v: unknown) => setDraf((d) => d && ({ ...d, isi: { ...d.isi, [k]: v } }) as Draf);

  const kodeBaru = (k: Kelompok) => {
    const h = AWALAN[k];
    return h + (Math.max(0, ...aturan.filter((a) => a.kode[0] === h).map((a) => Number(a.kode.slice(1)))) + 1);
  };

  const tambahAturan = () => {
    const k = saring === 'semua' ? 'ringan' : saring;
    buka({ jenis: 'aturan', baru: true, isi: keDrafAturan({ kode: kodeBaru(k), nama: '', kelompok: k, poin: 1, bukti: 'Foto dan/atau bukti CCTV', dendaSatuan: 0, satuan: null, suratLangsung: null, batasUlang: null, aktif: true }) });
  };

  async function sakelar(a: Aturan) {
    if (sibuk) return;
    const aktif = !a.aktif;
    if (!(await kirim('PUT', { jenis: 'aturan', data: { ...a, aktif }, baru: false }))) return;
    if (draf?.jenis === 'aturan' && draf.isi.kode === a.kode) {
      set('aktif', aktif);
      setAsal((s) => JSON.stringify({ ...JSON.parse(s), aktif }));
    }
    tampil(`${a.kode} ${aktif ? 'diaktifkan' : 'dinonaktifkan'}.`);
  }

  async function simpan() {
    if (!draf) return;
    const s: Record<string, string> = {};
    if (draf.jenis === 'aturan' && draf.isi.mode === 'satuan') {
      if (!Number(draf.isi.nominal)) s.nominal = 'Isi nominal denda.';
      if (!draf.isi.satuan.trim()) s.satuan = 'Isi satuan, mis. malam.';
    }
    if (draf.jenis === 'tingkat' && !Number(draf.isi.ambang)) s.ambang = 'Isi jumlah poin.';
    setSalah(s);
    if (Object.keys(s).length) return;

    const isi = draf.jenis === 'aturan' ? keAturan(draf.isi) : { ...draf.isi, ambang: Number(draf.isi.ambang), denda: Number(draf.isi.denda) };
    if (!(await kirim('PUT', { jenis: draf.jenis, data: isi, baru: draf.baru }))) return;
    if (draf.jenis === 'aturan') {
      const k = draf.isi.kelompok;
      setTerbuka((t) => new Set(t).add(k));
    }
    tampil(draf.jenis === 'aturan' ? `${draf.isi.kode} tersimpan.` : `Tingkat ${draf.isi.ambang} poin tersimpan.`);
    setDraf(null);
  }

  async function hapus(ambang: number) {
    if (!window.confirm(`Hapus tingkat ${ambang} poin?`)) return;
    if (!(await kirim('DELETE', { ambang }))) return;
    tampil(`Tingkat ${ambang} poin dihapus.`);
    setDraf(null);
  }

  /* ---------- Daftar ---------- */
  const q = cari.trim().toLowerCase();
  const grup = KELOMPOK.filter((k) => saring === 'semua' || saring === k)
    .map((k) => ({ k, isi: aturan.filter((a) => a.kelompok === k && `${a.kode} ${a.nama}`.toLowerCase().includes(q)) }))
    .filter((g) => g.isi.length);

  const daftarAturan = (
    <div className="pn-kolom">
      <div className="pn-alat">
        <div className="pn-cari">
          <Search size={18} aria-hidden />
          <input type="search" aria-label="Cari pelanggaran" placeholder="Cari kode atau nama" value={cari} onChange={(e) => setCari(e.target.value)} />
        </div>
        {bisaUbah && (
          <button type="button" className="btn compact" onClick={tambahAturan}>
            <Plus size={16} /> Tambah
          </button>
        )}
      </div>
      <div className="pn-chips" role="group" aria-label="Saring kelompok">
        {(['semua', ...KELOMPOK] as const).map((k) => (
          <button key={k} type="button" aria-pressed={saring === k} onClick={() => { setSaring(k); if (k !== 'semua') setTerbuka((t) => new Set(t).add(k)); }}>
            {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
      {!grup.length && (
        <div className="card pn-kosong">
          <p>Tidak ada pelanggaran yang cocok.</p>
          <p className="muted">Coba kata lain atau pilih Semua.</p>
        </div>
      )}
      {grup.map(({ k, isi }) => (
        <Lipat
          key={k}
          className="card pn-lipat pn-grup"
          buka={!!q || terbuka.has(k)}
          ubah={() => setTerbuka((t) => { const n = new Set(t); if (!n.delete(k)) n.add(k); return n; })}
          kepala={<>{k} <span className="pn-jml">{isi.length}</span></>}
        >
          {isi.map((a, n) => (
            <div className="pn-baris pn-geser" key={a.kode} style={{ '--i': Math.min(n, 10) } as React.CSSProperties} data-mati={!a.aktif} data-pilih={kunci === `aturan-${a.kode}`}>
              <button type="button" className="pn-buka" onClick={() => buka({ jenis: 'aturan', baru: false, isi: keDrafAturan(a) })}>
                <span className="pn-kode">{a.kode}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="pn-nama">{a.nama}</span>
                  <TagAturan a={a} tangga={tangga} />
                </span>
              </button>
              <span className="pn-sakelar">
                <label className="switch">
                  <input type="checkbox" checked={a.aktif} disabled={!bisaUbah} onChange={() => sakelar(a)} aria-label={`${a.kode} aktif`} />
                  <span className="track" />
                  <span className="thumb" />
                </label>
              </span>
            </div>
          ))}
        </Lipat>
      ))}
    </div>
  );

  const daftarTangga = (
    <div className="pn-kolom">
      {tangga.map((t) => (
        <div className="pn-tingkat" key={t.ambang}>
          <div className="pn-node">{t.ambang}<small>poin</small></div>
          <button type="button" className="card" data-pilih={kunci === `tingkat-${t.ambang}`}
            onClick={() => buka({ jenis: 'tingkat', baru: false, isi: { ...t, ambang: String(t.ambang), denda: String(t.denda) } })}>
            <b>{t.nama}</b>
            <span className="muted">{t.tindakan}</span>
            {(t.denda > 0 || t.akhiriSewa) && (
              <span className="pn-tags">
                {t.denda > 0 && <span className="pn-tag warn">denda {rp(t.denda)}</span>}
                {t.akhiriSewa && <span className="pn-tag merah">usul akhiri sewa</span>}
              </span>
            )}
          </button>
        </div>
      ))}
      {bisaUbah && (
        <button type="button" className="btn secondary" onClick={() => buka({ jenis: 'tingkat', baru: true, isi: { ambang: '', nama: '', denda: '0', tindakan: '', pesan: PESAN_AWAL, akhiriSewa: false } })}>
          <Plus size={16} /> Tambah tingkat
        </button>
      )}
    </div>
  );

  /* ---------- Panel edit ---------- */
  const bidang = (label: string, isi: React.ReactNode, galatIsian?: string) => (
    <label className="pn-f">
      <span>{label}</span>
      {isi}
      {galatIsian && <small className="pn-err" role="alert">{galatIsian}</small>}
    </label>
  );
  const pilihan = <T extends string>(label: string, daftar: readonly (readonly [T, string])[], nilai: T, pilih: (v: T) => void) => (
    <div className="pn-f">
      <span>{label}</span>
      <div className="pn-seg" role="group" aria-label={label}>
        {daftar.map(([v, t]) => (
          <button key={v} type="button" aria-pressed={nilai === v} onClick={() => pilih(v)}>{t}</button>
        ))}
      </div>
    </div>
  );

  function formAturan(d: DrafAturan, baru: boolean) {
    const surat = tangga.find((t) => t.ambang === d.suratLangsung);
    const ulang = [1, 2, 3, 4, 5];
    if (d.batasUlang && !ulang.includes(d.batasUlang)) ulang.push(d.batasUlang);
    return (
      <>
        <h3>Pelanggaran</h3>
        {bidang('Nama pelanggaran', <textarea rows={2} maxLength={120} value={d.nama} onChange={(e) => set('nama', e.target.value)} />)}
        {pilihan('Kelompok', [['ringan', 'Ringan'], ['sedang', 'Sedang'], ['berat', 'Berat']] as const, d.kelompok, (v) => {
          set('kelompok', v);
          if (baru) set('kode', kodeBaru(v));
        })}
        {bidang('Bukti yang sah', <input maxLength={300} value={d.bukti} onChange={(e) => set('bukti', e.target.value)} />)}

        <h3>Hukuman</h3>
        <div className="pn-f">
          <span>Poin</span>
          <div className="pn-stepper">
            <button type="button" aria-label="Kurangi poin" onClick={() => set('poin', Math.max(0, d.poin - 1))}>−</button>
            <input aria-label="Poin" inputMode="numeric" value={d.poin} onChange={(e) => set('poin', Math.min(100, Number(angkaSaja(e.target.value))))} />
            <button type="button" aria-label="Tambah poin" onClick={() => set('poin', Math.min(100, d.poin + 1))}>+</button>
          </div>
        </div>
        {pilihan('Denda uang', [['tidak', 'Tidak ada'], ['satuan', 'Per satuan'], ['manual', 'Ganti rugi']] as const, d.mode, (v) => set('mode', v))}
        {d.mode === 'satuan' && (
          <div className="pn-dua">
            {bidang('Nominal (Rp)', <input inputMode="numeric" value={d.nominal} onChange={(e) => set('nominal', angkaSaja(e.target.value))} />, salah.nominal)}
            {bidang('Per', <input maxLength={20} placeholder="malam" value={d.satuan} onChange={(e) => set('satuan', e.target.value)} />, salah.satuan)}
          </div>
        )}
        {d.mode === 'manual' && <p className="muted pn-f">Nominalnya diisi saat pelanggaran dicatat.</p>}

        <h3>Kondisi khusus</h3>
        {bidang('Langsung kena sanksi', (
          <select value={d.suratLangsung ?? ''} onChange={(e) => set('suratLangsung', e.target.value ? Number(e.target.value) : null)}>
            <option value="">Tidak, ikut total poin</option>
            {tangga.map((t) => <option key={t.ambang} value={t.ambang}>{t.nama}</option>)}
          </select>
        ))}
        {bidang('Usulkan akhiri sewa', (
          <select value={d.batasUlang ?? ''} onChange={(e) => set('batasUlang', e.target.value ? Number(e.target.value) : null)}>
            <option value="">Tidak</option>
            {ulang.map((n) => <option key={n} value={n}>Pada kejadian ke-{n}</option>)}
          </select>
        ))}

        <div className="pn-ringkas">
          <b>Kalau pelanggaran ini dicatat</b>
          <ul>
            <li>{d.poin ? `Menambah ${d.poin} poin.` : 'Tidak menambah poin.'}</li>
            {d.poin > 0 && parameter.poinEskalasi > 0 && <li>Diulang dalam {parameter.jendelaEskalasiHari} hari: tambah {parameter.poinEskalasi} poin lagi.</li>}
            {d.mode === 'satuan' && <li>Denda {rp(Number(d.nominal))} per {d.satuan || '…'}.</li>}
            {d.mode === 'manual' && <li>Nilai ganti rugi diisi saat pelanggaran dicatat.</li>}
            {surat && <li>Langsung mendapat “{surat.nama}”.</li>}
            {d.batasUlang && <li>Kejadian ke-{d.batasUlang}: sistem mengusulkan akhiri sewa.</li>}
          </ul>
        </div>
      </>
    );
  }

  function formTingkat(d: DrafTingkat, baru: boolean) {
    const pakai = aturan.filter((a) => a.suratLangsung === Number(d.ambang)).map((a) => a.kode);
    const contoh: Record<string, string> = { nama: 'Dina', pelanggaran: 'S3 Tidak mengunci gerbang', tanggal: hariWib(0), poin: '2', total: d.ambang || '0', sanksi: d.nama || '…', denda: rp(Number(d.denda)) };
    const isiPesan = (d.pesan || 'Halo {nama}, pada {tanggal} tercatat: {pelanggaran}.').replace(/\{(\w+)\}/g, (utuh, k) => contoh[k] ?? utuh);
    // Sama dengan yang ditambahkan saat pesan sungguhan disusun di lib/poin/layanan.ts.
    const ekor = `${Number(d.denda) && !isiPesan.includes(contoh.denda) ? ` Denda ${contoh.denda}.` : ''} Keberatan dapat disampaikan dalam ${parameter.jamKeberatan} jam sejak pesan ini, disertai bukti.`;
    const sisip = (p: string) => {
      const t = pesanRef.current;
      if (!t) return;
      t.setRangeText(`{${p}}`, t.selectionStart, t.selectionEnd, 'end');
      set('pesan', t.value);
      t.focus();
    };
    return (
      <>
        <h3>Sanksi</h3>
        {baru && bidang('Berlaku saat total poin mencapai', <input inputMode="numeric" value={d.ambang} onChange={(e) => set('ambang', angkaSaja(e.target.value))} />, salah.ambang)}
        {bidang('Nama sanksi', <input maxLength={120} value={d.nama} onChange={(e) => set('nama', e.target.value)} />)}
        {bidang('Tindakan wajib', <input maxLength={300} value={d.tindakan} onChange={(e) => set('tindakan', e.target.value)} />)}
        {bidang('Denda (Rp, 0 = tanpa denda)', <input inputMode="numeric" value={d.denda} onChange={(e) => set('denda', angkaSaja(e.target.value))} />)}
        <div className="switch-row pn-f">
          <span className="switch-label">Usulkan pengakhiran sewa</span>
          <label className="switch">
            <input type="checkbox" checked={d.akhiriSewa} onChange={(e) => set('akhiriSewa', e.target.checked)} aria-label="Usulkan pengakhiran sewa" />
            <span className="track" />
            <span className="thumb" />
          </label>
        </div>

        <h3>Pesan WhatsApp</h3>
        <textarea ref={pesanRef} rows={5} maxLength={1000} aria-label="Teks pesan WhatsApp" value={d.pesan} onChange={(e) => set('pesan', e.target.value)} />
        <div className="pn-sisip">
          {PENANDA.map((p) => <button key={p} type="button" onClick={() => sisip(p)}>+ {p}</button>)}
        </div>
        <p className="muted">Yang diterima penghuni (contoh):</p>
        <div className="pn-bubble">{isiPesan}{ekor}</div>
        {!baru && bisaUbah && (pakai.length
          ? <p className="muted" style={{ marginTop: 14 }}>Tingkat ini tidak bisa dihapus karena dipakai {pakai.join(', ')}.</p>
          : (
            <button type="button" className="btn-plain danger" style={{ marginTop: 10 }} disabled={sibuk} onClick={() => hapus(Number(d.ambang))}>
              <Trash2 size={16} /> Hapus tingkat ini
            </button>
          ))}
      </>
    );
  }

  const judul = !draf ? '' : draf.jenis === 'aturan'
    ? (draf.baru ? `Pelanggaran baru · ${draf.isi.kode}` : `${bisaUbah ? 'Ubah' : 'Lihat'} ${draf.isi.kode}`)
    : (draf.baru ? 'Tingkat baru' : `Tingkat ${draf.isi.ambang} poin`);

  const sisi = (
    <div className="pn-sisi">
      {draf && <div className="pn-scrim" onClick={tutup} />}
      <AnimatePresence mode="wait">
        {draf ? (
          <motion.aside
            key="edit"
            ref={panel}
            tabIndex={-1}
            className="pn-editor"
            aria-label={judul}
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.22, ease: HALUS }}
          >
            <div className="pn-ekepala">
              <h2>{judul}</h2>
              <button type="button" className="pn-x" onClick={tutup} aria-label="Tutup"><X size={20} /></button>
            </div>
            <motion.div key={kunci} className="pn-ebadan" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2, ease: HALUS }}>
              <fieldset disabled={!bisaUbah || sibuk}>
                {draf.jenis === 'aturan' ? formAturan(draf.isi, draf.baru) : formTingkat(draf.isi, draf.baru)}
              </fieldset>
            </motion.div>
            <div className="pn-ekaki">
              {galat && <p className="pn-err" role="alert">{galat}</p>}
              {kotor && <span className="muted">Belum disimpan</span>}
              <button type="button" className="btn compact secondary" onClick={tutup}>{bisaUbah ? 'Batal' : 'Tutup'}</button>
              {bisaUbah && (
                <button type="button" className="btn compact" disabled={sibuk || !(kotor || draf.baru)} onClick={simpan}>
                  {sibuk && <LoaderCircle size={16} className="spin" />}
                  Simpan
                </button>
              )}
            </div>
          </motion.aside>
        ) : (
          <motion.div key="kosong" className="card pn-idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
            <p><b>Belum ada yang dipilih</b></p>
            <p className="muted">Klik {tab === 'aturan' ? 'pelanggaran' : 'tingkat'} di daftar untuk {bisaUbah ? 'mengubahnya' : 'melihatnya'}.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  /* ---------- Angka umum ---------- */
  const tersimpan = Object.fromEntries(Object.entries(parameter).map(([k, v]) => [k, String(v)])) as Record<keyof Parameter, string>;
  const nilai = { ...tersimpan, ...ubahan };
  const beda = (Object.keys(tersimpan) as (keyof Parameter)[]).filter((k) => nilai[k] !== tersimpan[k]);
  const ubahUmum = (k: keyof Parameter, v: string) => setUbahan((u) => ({ ...u, [k]: v }));
  const angka = (k: keyof Parameter, label: string) => (
    <input aria-label={label} inputMode="numeric" value={nilai[k]} data-ubah={nilai[k] !== tersimpan[k]} onChange={(e) => ubahUmum(k, angkaSaja(e.target.value))} />
  );

  async function simpanUmum() {
    const isi = Object.fromEntries(Object.entries(nilai).map(([k, v]) => [k, k === 'berlakuSejak' ? v : v === '' ? null : Number(v)]));
    if (!(await kirim('PUT', { jenis: 'parameter', data: isi }))) return;
    setUbahan({});
    tampil('Angka umum tersimpan.');
  }

  const umum = (
    <form className="pn-umum" onSubmit={(e) => { e.preventDefault(); simpanUmum(); }}>
      <fieldset disabled={!bisaUbah || sibuk}>
        <section className="card">
          <h2>Pemberlakuan</h2>
          <p className="muted">Beri masa sosialisasi 14 hari. Kosong berarti poin belum berlaku.</p>
          <div className="pn-kalimat">
            Poin mulai berlaku
            <input type="date" aria-label="Poin mulai berlaku" value={nilai.berlakuSejak} data-ubah={nilai.berlakuSejak !== tersimpan.berlakuSejak} onChange={(e) => ubahUmum('berlakuSejak', e.target.value)} />
            {bisaUbah && <button type="button" className="btn-plain" onClick={() => ubahUmum('berlakuSejak', hariWib(14))}>14 hari lagi</button>}
          </div>
        </section>
        <section className="card">
          <h2>Poin berkurang</h2>
          <div className="pn-kalimat">Poin hangus setelah {angka('masaHangusHari', 'Masa hangus (hari)')} hari.</div>
          <div className="pn-kalimat">Tiap {angka('hariBersih', 'Hari bersih')} hari tanpa pelanggaran, poin turun {angka('poinTurun', 'Poin turun')}.</div>
          <p className="muted">0 hari = tanpa pengurangan.</p>
        </section>
        <section className="card">
          <h2>Mengulang pelanggaran yang sama</h2>
          <div className="pn-kalimat">Diulang dalam {angka('jendelaEskalasiHari', 'Jendela eskalasi (hari)')} hari, tambah {angka('poinEskalasi', 'Tambahan poin')} poin.</div>
        </section>
        <section className="card">
          <h2>Batas waktu</h2>
          <div className="pn-kalimat">Penghuni diberi tahu maksimal {angka('jamPemberitahuan', 'Batas pemberitahuan (jam)')} jam.</div>
          <div className="pn-kalimat">Penghuni boleh keberatan selama {angka('jamKeberatan', 'Masa keberatan (jam)')} jam.</div>
          <div className="pn-kalimat">Keberatan diputuskan maksimal {angka('jamKeputusan', 'Batas keputusan (jam)')} jam.</div>
          <div className="pn-kalimat">Denda dibayar maksimal {angka('hariBayarDenda', 'Batas bayar denda (hari)')} hari.</div>
        </section>
      </fieldset>
      {beda.length > 0 && (
        <div className="card pn-bar">
          <span className="muted">{beda.length} perubahan belum disimpan</span>
          <button type="button" className="btn compact secondary" onClick={() => { setUbahan({}); setGalat(null); }}>Batal</button>
          <button type="submit" className="btn compact" disabled={sibuk}>
            {sibuk && <LoaderCircle size={16} className="spin" />}
            Simpan
          </button>
        </div>
      )}
    </form>
  );

  return (
    <div className="pn">
      {toast}
      {banner}
      {!parameter.berlakuSejak && (
        <div className="banner warn" role="status">
          <CircleAlert size={16} />
          <span>
            Poin belum berlaku; catatan pelanggaran belum dihitung.
            <br />
            {bisaUbah && <button type="button" className="btn-plain" onClick={() => pindahTab('umum')}>Atur tanggal mulai</button>}
          </span>
        </div>
      )}
      <Tab
        label="Bagian aturan poin"
        aktif={tab}
        pilih={pindahTab}
        daftar={[{ id: 'aturan', teks: 'Pelanggaran' }, { id: 'tangga', teks: 'Tangga sanksi' }, { id: 'umum', teks: 'Angka umum' }]}
      />
      <p className="muted">
        Perubahan hanya berlaku untuk catatan baru; catatan lama menyimpan angkanya sendiri.
        {!bisaUbah && ' Anda hanya bisa melihat; perubahan dilakukan Owner.'}
      </p>
      {tab === 'umum' ? umum : (
        <div className="pn-split">
          {tab === 'aturan' ? daftarAturan : daftarTangga}
          {sisi}
        </div>
      )}
    </div>
  );
}
