'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CircleAlert, Copy, Eye, ImagePlus, LoaderCircle, MessageCircle, Search, ShieldCheck, TriangleAlert } from 'lucide-react';
import { digits } from '@/lib/dashboard/format';
import type { CatatanTampil, DataPelanggaran, PenghuniPelanggaran } from '@/lib/poin/layanan';
import { HALUS, Lipat, rp, Tab, useToast } from '@/components/poin/Bersama';

const API = '/api/ops/admin/pelanggaran';
const hariWib = (mundur = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() - mundur * 864e5));
const tgl = (t: string) => new Date(`${t.slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
const KELOMPOK = ['ringan', 'sedang', 'berat'] as const;
const TINGKAT = [
  { nama: 'Aman', sub: 'Poin 0', Ikon: ShieldCheck },
  { nama: 'Dipantau', sub: 'Poin 1–2', Ikon: Eye },
  { nama: 'Tindak', sub: 'Poin 3+', Ikon: TriangleAlert },
];
const tingkat = (poin: number) => (poin <= 0 ? 0 : poin <= 2 ? 1 : 2);

const isianKosong = () => ({
  idPenghuni: '', kode: '', tanggal: hariWib(), jam: '', area: '', deskripsi: '', tindakan: '', buktiUrl: '', saksi: '', jumlahSatuan: '',
});
type Isian = ReturnType<typeof isianKosong>;
interface Pratinjau { dihitung: boolean; sebelum: number; sesudah: number; eskalasi: number; menunggu: number; sanksi: { nama: string; denda: number }[] }
type Kirim = (body: Record<string, unknown>, sukses: string) => Promise<boolean>;
type Akun = { kode: number; nama: string };

const LABEL_STATUS: Record<string, [string, string]> = {
  dicatat: ['Belum berlaku', 'warn'], berlaku: ['Berlaku', 'merah'], dibatalkan: ['Dibatalkan', ''], void: ['Void', ''], lama: ['Catatan lama (tanpa poin)', ''],
};

type Tahap = 'beritahu' | 'putus' | 'sanksi' | 'tinjau' | 'tunggu';
const TAHAP: [Tahap, string][] = [
  ['beritahu', 'Belum diberi tahu'], ['putus', 'Keberatan menunggu keputusan'], ['sanksi', 'Sanksi belum dilaksanakan'],
  ['tinjau', 'Perlu ditinjau'], ['tunggu', 'Menunggu masa keberatan'],
];

function tahap(c: CatatanTampil): Tahap[] {
  const t: Tahap[] = [];
  if (c.status === 'dicatat') t.push(c.keberatanPada ? 'putus' : c.diberitahuPada ? 'tunggu' : 'beritahu');
  if (c.sanksi.some((s) => s.status === 'belum_dilaksanakan')) t.push('sanksi');
  if (c.kurang.length || c.sanksi.some((s) => s.perluDitinjau)) t.push('tinjau');
  return t;
}

function Jalur({ langkah }: { langkah: number }) {
  return (
    <div className="pn-jalur">
      {['Dicatat', 'Diberi tahu', 'Berlaku'].map((t, n) => <span key={t} className={n <= langkah ? 'a' : ''}>{t}</span>)}
    </div>
  );
}

function Meter({ dari, ke = dari, maks }: { dari: number; ke?: number; maks: number }) {
  if (!maks) return null;
  return (
    <span className="pn-meter" role="img" aria-label={`${ke} dari ${maks} poin`}>
      {Array.from({ length: maks }, (_, i) => <i key={i} className={i < dari ? 'a' : i < ke ? 'n' : ''} />)}
    </span>
  );
}

function Alasan({ label, tombol, sibuk, simpan, batal }: {
  label: string; tombol: string; sibuk: boolean; simpan: (alasan: string) => void; batal: () => void;
}) {
  const [alasan, setAlasan] = useState('');
  return (
    <form className="pn-kolom" onSubmit={(e) => { e.preventDefault(); simpan(alasan); }}>
      <label className="pn-f" style={{ marginBottom: 0 }}>
        <span>{label}</span>
        <textarea rows={3} maxLength={500} required autoFocus value={alasan} onChange={(e) => setAlasan(e.target.value)} />
      </label>
      <div className="pn-aksi">
        <button type="submit" className="btn" disabled={sibuk || !alasan.trim()}>{tombol}</button>
        <button type="button" className="btn secondary" onClick={batal}>Batal</button>
      </div>
    </form>
  );
}

function TombolWa({ c, p, kelas }: { c: CatatanTampil; p: PenghuniPelanggaran; kelas: string }) {
  const nomor = digits(p.hp);
  if (!c.pesanWa || !nomor) return null;
  return (
    <a className={kelas} href={`https://wa.me/${nomor}?text=${encodeURIComponent(c.pesanWa)}`} target="_blank" rel="noopener noreferrer">
      <MessageCircle size={16} /> Kirim WA
    </a>
  );
}

function Salin({ teks }: { teks: string }) {
  const [disalin, setDisalin] = useState(false);
  return (
    <button type="button" className="btn-plain" onClick={() => navigator.clipboard.writeText(teks).then(() => setDisalin(true))}>
      <Copy size={16} /> {disalin ? 'Tersalin' : 'Salin pesan'}
    </button>
  );
}

interface PropAksi { c: CatatanTampil; p: PenghuniPelanggaran; owner: boolean; sibuk: boolean; kirim: Kirim; akunKas: Akun[] }

const beritahu = (id: number, kirim: Kirim) => {
  if (window.confirm('Pesan sudah dikirim ke penghuni? Masa keberatan mulai dihitung sekarang.')) kirim({ aksi: 'beritahu', id }, 'Ditandai sudah diberi tahu.');
};

/** Tombol untuk satu tahap; dipakai di antrean dan di riwayat. */
function Aksi({ t, c, p, owner, sibuk, kirim, akunKas }: PropAksi & { t: Tahap }) {
  const [minta, setMinta] = useState(false);
  const [kas, setKas] = useState<Record<number, string>>({});
  const tombol = (label: string, aksi: () => void, utama = false) => (
    <button type="button" className={utama ? 'btn' : 'btn secondary'} disabled={sibuk} onClick={aksi}>{label}</button>
  );

  if (t === 'beritahu') {
    return (
      <>
        <Jalur langkah={0} />
        {!digits(p.hp) && <p className="muted">Nomor WA penghuni belum ada. Salin pesannya lewat Detail.</p>}
        <div className="pn-aksi">
          <TombolWa c={c} p={p} kelas="btn" />
          {tombol('Sudah saya kirim', () => beritahu(c.id, kirim))}
        </div>
      </>
    );
  }
  if (t === 'tunggu') {
    return (
      <>
        <Jalur langkah={1} />
        <p className="muted">Berlaku otomatis setelah {c.batasKeberatan} bila tidak ada keberatan.</p>
        {minta ? (
          <Alasan label="Alasan keberatan penghuni" tombol="Simpan keberatan" sibuk={sibuk} batal={() => setMinta(false)}
            simpan={async (alasan) => { if (await kirim({ aksi: 'keberatan', id: c.id, alasan }, 'Keberatan dicatat.')) setMinta(false); }} />
        ) : <div className="pn-aksi">{tombol('Catat keberatan', () => setMinta(true))}</div>}
      </>
    );
  }
  if (t === 'putus') {
    return (
      <>
        <p className="pn-kutip"><b>Keberatan:</b> {c.keberatanAlasan}</p>
        {owner ? (
          <div className="pn-aksi">
            {tombol('Tetap berlaku', () => kirim({ aksi: 'putuskan', id: c.id, hasil: 'berlaku' }, 'Catatan diberlakukan.'), true)}
            {tombol('Terima keberatan', () => kirim({ aksi: 'putuskan', id: c.id, hasil: 'dibatalkan' }, 'Keberatan diterima.'))}
          </div>
        ) : <p className="muted">Menunggu keputusan Owner.</p>}
      </>
    );
  }
  if (t === 'sanksi') {
    return (
      <>
        {c.sanksi.filter((s) => s.status === 'belum_dilaksanakan').map((s) => (
          <div key={s.id} className="pn-kolom">
            <span className="pn-tags">
              <span className="pn-tag merah">{s.nama}</span>
              {s.denda > 0 && <span className="pn-tag warn">denda {rp(s.denda)}{s.jatuhTempo ? `, tempo ${tgl(s.jatuhTempo)}` : ''}</span>}
            </span>
            {s.denda === 0 ? <div className="pn-aksi">{tombol('Tandai selesai', () => kirim({ aksi: 'selesai', id: s.id }, 'Sanksi ditandai selesai.'), true)}</div> : (
              <div className="pn-aksi">
                <select aria-label={`Uang denda ${s.nama} masuk ke`} value={kas[s.id] ?? ''} disabled={sibuk} onChange={(e) => setKas((k) => ({ ...k, [s.id]: e.target.value }))}>
                  <option value="">Uang masuk ke…</option>
                  {akunKas.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
                </select>
                <button type="button" className="btn" disabled={sibuk || !kas[s.id]} onClick={() => {
                  if (window.confirm(`Catat denda ${rp(s.denda)} sudah dibayar?`)) kirim({ aksi: 'bayar-denda', id: s.id, akunKas: Number(kas[s.id]) }, 'Pembayaran denda dicatat.');
                }}>Catat dibayar</button>
              </div>
            )}
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      {c.sanksi.filter((s) => s.perluDitinjau).map((s) => (
        <div key={s.id} className="pn-kolom">
          <p className="pn-kutip"><b>Perlu ditinjau:</b> sanksi &quot;{s.nama}&quot;. {s.perluDitinjau}</p>
          {owner && (
            <div className="pn-aksi">
              {tombol('Pertahankan', () => kirim({ aksi: 'tinjau', jenis: 'sanksi', id: s.id, batalkan: false }, 'Sanksi dipertahankan.'), true)}
              {tombol('Batalkan sanksi', () => { if (window.confirm(`Batalkan sanksi "${s.nama}"?`)) kirim({ aksi: 'tinjau', jenis: 'sanksi', id: s.id, batalkan: true }, 'Sanksi dibatalkan.'); })}
            </div>
          )}
        </div>
      ))}
      {c.kurang.map((k) => {
        const label = `${k.nama}${k.denda ? ` (denda ${rp(k.denda)})` : ''}`;
        const putus = (buat: boolean) => kirim({ aksi: 'tinjau', jenis: 'kurang', id: c.id, sanksiJenis: k.jenis, ambang: k.ambang, buat }, buat ? 'Sanksi dibuat.' : 'Sanksi diabaikan.');
        return (
          <div key={`${k.jenis}-${k.ambang}`} className="pn-kolom">
            <p className="pn-kutip"><b>Perlu ditinjau:</b> menurut riwayat, catatan ini seharusnya memuat &quot;{label}&quot;. Belum dibuat.</p>
            {owner && (
              <div className="pn-aksi">
                {tombol('Buat sanksi', () => { if (window.confirm(`Buat "${label}"?`)) putus(true); }, true)}
                {tombol('Abaikan', () => { if (window.confirm(`Abaikan "${label}"? Tidak akan ditanyakan lagi.`)) putus(false); })}
              </div>
            )}
          </div>
        );
      })}
      {!owner && <p className="muted">Menunggu keputusan Owner.</p>}
    </>
  );
}

function Detail({ c, owner, sibuk, kirim }: PropAksi) {
  const [minta, setMinta] = useState(false);
  return (
    <details className="pn-detail">
      <summary>Detail dan bukti</summary>
      <p>{c.deskripsi}</p>
      <p className="muted">#{c.id} · {c.tanggal}{c.jam ? ` ${c.jam}` : ''}{c.area ? ` · ${c.area}` : ''}</p>
      <p className="muted">
        Bukti:{' '}
        {c.buktiUrl ? <a href={c.buktiUrl} target="_blank" rel="noopener noreferrer">buka berkas</a> : null}
        {c.buktiUrl && c.saksi ? ' · ' : ''}{c.saksi ? `saksi: ${c.saksi}` : ''}{!c.buktiUrl && !c.saksi ? '-' : ''}
      </p>
      {c.status !== 'dicatat' && c.keberatanAlasan && <p>Keberatan: {c.keberatanAlasan}</p>}
      {c.voidAlasan && <p>Alasan void: {c.voidAlasan}</p>}
      {minta ? (
        <Alasan label="Alasan void (catatan tetap tersimpan, sanksi yang belum selesai dibatalkan)" tombol="Void catatan ini" sibuk={sibuk} batal={() => setMinta(false)}
          simpan={async (alasan) => { if (await kirim({ aksi: 'void', id: c.id, alasan }, 'Catatan di-void.')) setMinta(false); }} />
      ) : (
        <div className="pn-aksi">
          {c.pesanWa && <Salin teks={c.pesanWa} />}
          {owner && c.status !== 'void' && c.status !== 'lama' && <button type="button" className="btn-plain danger" disabled={sibuk} onClick={() => setMinta(true)}>Void catatan</button>}
        </div>
      )}
    </details>
  );
}

export default function PelanggaranPanel({ owner }: { owner: boolean }) {
  const [data, setData] = useState<DataPelanggaran | null>(null);
  const [akunKas, setAkunKas] = useState<Akun[]>([]);
  const [isi, setIsi] = useState<Isian>(isianKosong);
  const [pratinjau, setPratinjau] = useState<Pratinjau | { galat: string } | null>(null);
  const [tab, setTab] = useState<'tindak' | 'catat' | 'riwayat' | null>(null);
  const [langkah, setLangkah] = useState(1);
  const [cariOrang, setCariOrang] = useState('');
  const [cariAturan, setCariAturan] = useState('');
  const [cariRiwayat, setCariRiwayat] = useState('');
  const [grupBuka, setGrupBuka] = useState<Set<string>>(() => new Set(['ringan']));
  const [orangBuka, setOrangBuka] = useState<Set<string>>(() => new Set());
  const [saring, setSaring] = useState<number | null>(null);
  const [luas, setLuas] = useState(false);
  const [baru, setBaru] = useState<number | null>(null);
  const [foto, setFoto] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [mengunggah, setMengunggah] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [toast, tampil] = useToast();
  // Satu ID per isian: klik ganda tidak membuat dua catatan.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  async function minta(method: 'GET' | 'POST', body?: unknown) {
    const res = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Gagal memproses.');
    return json;
  }

  async function jalankan(kerja: () => Promise<void>) {
    setSibuk(true);
    setGalat(null);
    try {
      await kerja();
      return true;
    } catch (e: unknown) {
      setGalat(e instanceof Error ? e.message : 'Gagal memproses.');
      return false;
    } finally {
      setSibuk(false);
    }
  }

  const kirim: Kirim = (body, sukses) =>
    jalankan(async () => {
      const hasil = (await minta('POST', body)).data;
      if (hasil) setData(hasil);
      tampil(hasil ? sukses : `${sukses} Daftar gagal dimuat; muat ulang halaman.`);
    });

  useEffect(() => {
    jalankan(async () => {
      const json = await minta('GET');
      setData(json.data);
      setAkunKas(json.akunKas ?? []);
    });
  }, []);

  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto); }, [foto]);

  const ubah = (k: keyof Isian, v: string) => setIsi((s) => ({ ...s, [k]: v }));
  const dataKirim = () => ({ ...isi, jumlahSatuan: isi.jumlahSatuan === '' ? 0 : Number(isi.jumlahSatuan) });

  const aturan = data?.aturan.find((a) => a.kode === isi.kode);
  const orang = data?.penghuni.find((p) => p.id === isi.idPenghuni);
  const perluJumlah = (aturan?.dendaSatuan ?? 0) > 0;
  const siapDiperkirakan = Boolean(isi.idPenghuni && isi.kode && isi.tanggal && (!perluJumlah || Number(isi.jumlahSatuan) > 0));

  // Dampak dihitung sendiri begitu isian penentu poin lengkap. `data` ikut dipantau agar angkanya tidak basi.
  useEffect(() => {
    setPratinjau(null);
    if (!siapDiperkirakan) return;
    let batal = false;
    const tunda = setTimeout(async () => {
      // Deskripsi dan bukti tidak memengaruhi poin, jadi tidak perlu menunggu keduanya diisi.
      const uji = { ...dataKirim(), jam: '', area: '', deskripsi: '-', tindakan: '', buktiUrl: '', saksi: '' };
      try {
        const hasil = (await minta('POST', { aksi: 'pratinjau', data: uji })).pratinjau;
        if (!batal) setPratinjau(hasil);
      } catch (e: unknown) {
        if (!batal) setPratinjau({ galat: e instanceof Error ? e.message : 'Dampak gagal dihitung.' });
      }
    }, 400);
    return () => {
      batal = true;
      clearTimeout(tunda);
    };
  }, [isi.idPenghuni, isi.kode, isi.tanggal, isi.jumlahSatuan, siapDiperkirakan, data]);

  const banner = galat && (
    <div className="banner error pn-pesan" role="alert">
      <CircleAlert size={16} />
      <span>{galat}</span>
    </div>
  );
  if (!data) return <div className="pn">{banner || <div className="card"><div className="skeleton" style={{ height: 80 }} aria-busy="true" /></div>}</div>;

  const maks = data.ambangTertinggi;
  const penghuni = [...data.penghuni].sort((a, b) => a.kamar.localeCompare(b.kamar, 'id', { numeric: true }) || a.nama.localeCompare(b.nama));
  const semua = penghuni.flatMap((p) => p.catatan.map((c) => ({ p, c, t: tahap(c) })));
  const antre = TAHAP.map(([k, judul]) => ({ k, judul, isi: semua.filter((x) => x.t.includes(k)) })).filter((g) => g.isi.length);
  // Yang hanya menunggu masa keberatan tidak butuh tindakan, jadi tidak ikut angka di tab.
  const perlu = semua.filter((x) => x.t.some((t) => t !== 'tunggu')).length;
  const aktif = tab ?? (antre.length ? 'tindak' : 'catat');
  const aksi = { owner, sibuk, kirim, akunKas };

  function pindahTab(t: 'tindak' | 'catat' | 'riwayat') {
    setTab(t);
    setGalat(null);
    if (t !== 'catat') setBaru(null);
  }

  function bukaLangkah(n: number) {
    setLangkah(n);
    if (n) setTimeout(() => document.getElementById(`pn-l${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 300);
  }

  const toggle = (set: React.Dispatch<React.SetStateAction<Set<string>>>, k: string) =>
    set((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; });

  const cariKotak = (label: string, nilai: string, set: (v: string) => void, placeholder: string) => (
    <div className="pn-cari" style={{ flex: 'none' }}>
      <Search size={18} aria-hidden />
      <input type="search" aria-label={label} placeholder={placeholder} value={nilai} onChange={(e) => set(e.target.value)} />
    </div>
  );

  /* ---------- Catat ---------- */
  async function unggah(berkas: File) {
    setMengunggah(true);
    setGalat(null);
    try {
      const f = new FormData();
      f.set('file', berkas);
      f.set('kind', 'pelanggaran');
      const res = await fetch('/api/ops/upload', { method: 'POST', body: f });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengunggah.');
      ubah('buktiUrl', json.url);
      setFoto(URL.createObjectURL(berkas));
    } catch (e: unknown) {
      setGalat(e instanceof Error ? e.message : 'Gagal mengunggah.');
    } finally {
      setMengunggah(false);
    }
  }

  const catat = () =>
    jalankan(async () => {
      const json = await minta('POST', { aksi: 'catat', requestId, data: dataKirim() });
      if (json.data) setData(json.data);
      setIsi(isianKosong());
      setRequestId(crypto.randomUUID());
      setFoto('');
      setLangkah(1);
      setCariOrang('');
      setCariAturan('');
      setLuas(false);
      if (json.data) {
        setBaru(json.id);
        window.scrollTo({ top: 0 });
      } else tampil('Pelanggaran tercatat. Daftar gagal dimuat; muat ulang halaman.');
    });

  const kurang = [
    !orang && 'penghuni',
    !aturan && 'pelanggaran',
    perluJumlah && !Number(isi.jumlahSatuan) && (aturan!.satuan === 'rupiah' ? 'nilai ganti rugi' : `jumlah ${aturan!.satuan}`),
    !isi.tanggal && 'tanggal',
    !isi.deskripsi.trim() && 'deskripsi',
    !isi.buktiUrl && !isi.saksi.trim() && 'foto atau saksi',
  ].filter(Boolean);

  const kepalaLangkah = (n: number, judul: string, ringkas: string, beres: boolean) => (
    <>
      <span className="pn-no" data-beres={beres}>{beres ? <Check size={16} /> : n}</span>
      <span className="pn-judul">{judul}<span>{ringkas}</span></span>
    </>
  );
  const q1 = cariOrang.trim().toLowerCase();
  const calon = penghuni.filter((p) => p.masihTinggal && `${p.nama} ${p.kamar}`.toLowerCase().includes(q1));
  const q2 = cariAturan.trim().toLowerCase();
  const grupAturan = KELOMPOK.map((k) => ({ k, isi: data.aturan.filter((a) => a.kelompok === k && `${a.kode} ${a.nama}`.toLowerCase().includes(q2)) })).filter((g) => g.isi.length);
  const lengkap3 = Boolean(isi.deskripsi.trim() && (isi.buktiUrl || isi.saksi.trim()));

  const hasil = pratinjau && !('galat' in pratinjau) ? pratinjau : null;
  const denda = hasil?.sanksi.reduce((s, x) => s + x.denda, 0) ?? 0;
  const [judulDampak, subDampak] = !siapDiperkirakan ? ['Dampak poin', 'Pilih penghuni dan pelanggaran']
    : !pratinjau ? ['Menghitung dampak…', '']
    : 'galat' in pratinjau ? ['Dampak belum bisa dihitung', pratinjau.galat]
    : !pratinjau.dihitung ? ['Tidak memberi poin atau sanksi', 'Poin belum berlaku pada tanggal kejadian.']
    : [`${pratinjau.sebelum} → ${pratinjau.sesudah} poin`, [pratinjau.sanksi.find((s) => !s.denda)?.nama, denda ? `Denda ${rp(denda)}` : ''].filter(Boolean).join(' · ') || 'Tidak ada sanksi baru'];

  const formCatat = (
    <div className="pn-alur">
      <div className="pn-kolom">
        <div id="pn-l1">
          <Lipat className="card pn-lipat" buka={langkah === 1} ubah={() => bukaLangkah(langkah === 1 ? 0 : 1)}
            kepala={kepalaLangkah(1, 'Penghuni', orang ? `${orang.nama} · kamar ${orang.kamar} · ${orang.total} poin` : 'Belum dipilih', !!orang)}>
            <div className="pn-isi">
              {cariKotak('Cari penghuni', cariOrang, setCariOrang, 'Cari nama atau nomor kamar')}
              <div className="pn-gulir">
                {!calon.length && <p className="muted">Tidak ada yang cocok.</p>}
                {calon.map((p) => (
                  <button key={p.id} type="button" className="pn-pilih" aria-pressed={p.id === isi.idPenghuni}
                    onClick={() => { ubah('idPenghuni', p.id); bukaLangkah(isi.kode ? 3 : 2); }}>
                    <span className="pn-ava">{p.kamar}</span>
                    <span className="pn-teks">{p.nama}<small>Kamar {p.kamar}</small></span>
                    <span className={`pn-tag${maks && p.total >= maks - 2 ? ' merah' : ''}`}>{p.total} poin</span>
                  </button>
                ))}
              </div>
            </div>
          </Lipat>
        </div>

        <div id="pn-l2">
          <Lipat className="card pn-lipat" buka={langkah === 2} ubah={() => bukaLangkah(langkah === 2 ? 0 : 2)}
            kepala={kepalaLangkah(2, 'Pelanggaran', aturan ? `${aturan.kode} · ${aturan.nama}` : 'Belum dipilih', !!aturan)}>
            <div className="pn-isi">
              {cariKotak('Cari pelanggaran', cariAturan, setCariAturan, 'Cari kode atau nama')}
              {!grupAturan.length && <p className="muted">Tidak ada yang cocok.</p>}
              {grupAturan.map((g) => (
                <Lipat key={g.k} className="pn-sub pn-grup" buka={!!q2 || grupBuka.has(g.k)} ubah={() => toggle(setGrupBuka, g.k)}
                  kepala={<>{g.k} <span className="pn-jml">{g.isi.length}</span></>}>
                  {g.isi.map((a, n) => (
                    <button key={a.kode} type="button" className="pn-pilih pn-geser" style={{ '--i': Math.min(n, 10) } as React.CSSProperties} aria-pressed={a.kode === isi.kode}
                      onClick={() => { setIsi((s) => ({ ...s, kode: a.kode, jumlahSatuan: '' })); bukaLangkah(orang ? 3 : 1); }}>
                      <span className="pn-kode">{a.kode}</span>
                      <span className="pn-teks">{a.nama}</span>
                      <span className={`pn-tag ${a.poin ? 'merah' : 'warn'}`}>{a.poin ? `${a.poin} poin` : a.dendaSatuan ? 'denda' : '0 poin'}</span>
                    </button>
                  ))}
                </Lipat>
              ))}
            </div>
          </Lipat>
        </div>

        <div id="pn-l3">
          <Lipat className="card pn-lipat" buka={langkah === 3} ubah={() => bukaLangkah(langkah === 3 ? 0 : 3)}
            kepala={kepalaLangkah(3, 'Kejadian dan bukti', lengkap3 ? `${tgl(isi.tanggal || hariWib())}${isi.buktiUrl ? ' · ada foto' : ''}${isi.saksi.trim() ? ' · ada saksi' : ''}` : 'Belum lengkap', lengkap3)}>
            <div className="pn-isi">
              {aturan?.bukti && <p className="muted pn-f">Bukti yang sah: {aturan.bukti}</p>}
              {aturan && perluJumlah && (
                <label className="pn-f">
                  <span>{aturan.satuan === 'rupiah' ? 'Nilai ganti rugi (Rp)' : `Jumlah ${aturan.satuan} (${rp(aturan.dendaSatuan)} per ${aturan.satuan})`}</span>
                  <input inputMode="numeric" value={isi.jumlahSatuan} onChange={(e) => ubah('jumlahSatuan', e.target.value.replace(/\D/g, ''))} />
                </label>
              )}
              <div className="pn-f">
                <span>Kapan</span>
                <div className="pn-cepat">
                  <button type="button" aria-pressed={isi.tanggal === hariWib()} onClick={() => ubah('tanggal', hariWib())}>Hari ini</button>
                  <button type="button" aria-pressed={isi.tanggal === hariWib(1)} onClick={() => ubah('tanggal', hariWib(1))}>Kemarin</button>
                  <input type="date" aria-label="Tanggal kejadian" max={hariWib()} value={isi.tanggal} onChange={(e) => ubah('tanggal', e.target.value)} />
                  <input type="time" aria-label="Jam (opsional)" value={isi.jam} onChange={(e) => ubah('jam', e.target.value)} />
                </div>
              </div>
              <label className="pn-f">
                <span>Area (opsional)</span>
                <input maxLength={100} placeholder="Contoh: Dapur lantai 1" value={isi.area} onChange={(e) => ubah('area', e.target.value)} />
              </label>
              <label className="pn-f">
                <span>Apa yang terjadi</span>
                <textarea rows={3} maxLength={500} value={isi.deskripsi} onChange={(e) => ubah('deskripsi', e.target.value)} />
              </label>
              <div className="pn-f">
                <span>Bukti: foto atau nama saksi</span>
                <label className="pn-foto">
                  {mengunggah ? <><LoaderCircle size={20} className="spin" /> Mengunggah…</>
                    : foto ? <><img src={foto} alt="Foto bukti" /> Ganti foto</>
                    : <><ImagePlus size={20} /> Ambil atau pilih foto (maks. 2 MB)</>}
                  <input type="file" accept="image/jpeg,image/png" disabled={mengunggah} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) unggah(f); }} />
                </label>
              </div>
              <label className="pn-f">
                <span>Saksi</span>
                <input maxLength={200} placeholder="Nama saksi atau staff" value={isi.saksi} onChange={(e) => ubah('saksi', e.target.value)} />
              </label>
              <details className="pn-detail">
                <summary>Tindakan di tempat (opsional)</summary>
                <input maxLength={500} aria-label="Tindakan di tempat" value={isi.tindakan} onChange={(e) => ubah('tindakan', e.target.value)} />
              </details>
            </div>
          </Lipat>
        </div>
      </div>

      <div className="pn-dampak-wadah" data-kosong={!orang || !aturan}>
        <div className="card pn-dampak" data-luas={luas}>
          <div className="pn-atas">
            <div role="status">
              <b>{judulDampak}</b>
              <div className="muted">{subDampak}</div>
            </div>
            <button type="button" className="pn-lihat" aria-expanded={luas} onClick={() => setLuas((l) => !l)}>{luas ? 'Tutup' : 'Rincian'}</button>
          </div>
          <div className="pn-rinci">
            {hasil?.dihitung && (
              <>
                <Meter dari={hasil.sebelum} ke={hasil.sesudah} maks={maks} />
                {hasil.eskalasi > 0 && <p className="muted">Termasuk eskalasi +{hasil.eskalasi} karena mengulang.</p>}
                {hasil.sanksi.map((s, i) => (
                  <p key={i} className="pn-tags">
                    <span className="pn-tag merah">{s.nama}</span>
                    {s.denda > 0 && <span className="pn-tag warn">{rp(s.denda)}</span>}
                  </p>
                ))}
              </>
            )}
            {!!hasil?.menunggu && <p className="muted">{hasil.menunggu} catatan lain milik penghuni ini belum berlaku dan belum ikut dihitung.</p>}
            <p className="muted">Setelah dicatat, poin berlaku {data.jamKeberatan} jam sejak penghuni diberi tahu.</p>
          </div>
          {kurang.length > 0 && <p className="pn-kurang">Belum diisi: {kurang.join(', ')}.</p>}
          <button type="button" className="btn" disabled={sibuk || mengunggah || kurang.length > 0} onClick={catat}>
            {sibuk && <LoaderCircle size={18} className="spin" />}
            Catat pelanggaran
          </button>
        </div>
      </div>
    </div>
  );

  const tercatat = baru === null ? undefined : semua.find((x) => x.c.id === baru);
  const sukses = tercatat && (
    <motion.section key={tercatat.c.id} className="card pn-sukses" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: HALUS }}>
      <motion.span className="pn-bulat" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.15, type: 'spring', stiffness: 300, damping: 18 }}>
        <Check size={30} />
      </motion.span>
      <div>
        <h2>Tercatat</h2>
        <p className="muted">
          {tercatat.c.diberitahuPada ? `Berlaku otomatis setelah ${tercatat.c.batasKeberatan} bila tidak ada keberatan.` : `Belum berlaku sampai ${tercatat.p.nama} diberi tahu.`}
        </p>
      </div>
      <Jalur langkah={tercatat.c.diberitahuPada ? 1 : 0} />
      {tercatat.c.pesanWa && (
        <>
          <div className="pn-bubble">{tercatat.c.pesanWa}</div>
          <div className="pn-aksi">
            <TombolWa c={tercatat.c} p={tercatat.p} kelas="btn" />
            <button type="button" className="btn secondary" disabled={sibuk} onClick={() => beritahu(tercatat.c.id, kirim)}>Sudah saya kirim</button>
          </div>
          <div><Salin teks={tercatat.c.pesanWa} /></div>
        </>
      )}
      <div className="pn-aksi">
        <button type="button" className="btn secondary" onClick={() => setBaru(null)}>Catat lagi</button>
        <button type="button" className="btn secondary" onClick={() => pindahTab('tindak')}>Lihat antrean</button>
      </div>
    </motion.section>
  );

  /* ---------- Ditindak ---------- */
  const tindak = !antre.length ? (
    <div className="card pn-kosong">
      <p><b>Semua beres</b></p>
      <p className="muted">Tidak ada yang menunggu.</p>
    </div>
  ) : (
    <div className="pn-antre">
      {antre.map((g) => (
        <div key={g.k}>
          <h2>{g.judul} · {g.isi.length}</h2>
          <AnimatePresence initial={false}>
            {g.isi.map(({ p, c }) => (
              <motion.article key={c.id} className="card pn-kartu" exit={{ opacity: 0, x: 24, scale: 0.97 }} transition={{ duration: 0.22, ease: HALUS }}>
                <div className="pn-atas">
                  <span className="pn-ava">{p.kamar}</span>
                  <div className="pn-teks">
                    <b>{p.nama}</b>
                    {c.kode ? `${c.kode} · ` : ''}{c.nama}
                    <small>{tgl(c.tanggal)}</small>
                  </div>
                  <span className={`pn-tag${c.poin ? ' merah' : ''}`}>{c.poin} poin</span>
                </div>
                <Aksi t={g.k} c={c} p={p} {...aksi} />
                <Detail c={c} p={p} {...aksi} />
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );

  /* ---------- Riwayat ---------- */
  const q3 = cariRiwayat.trim().toLowerCase();
  // Kartu menghitung yang masih tinggal; yang sudah keluar hanya muncul lewat pencarian.
  const tinggal = penghuni.filter((p) => p.masihTinggal);
  const jumlah = TINGKAT.map((_, i) => tinggal.filter((p) => tingkat(p.total) === i).length);
  const dasar = saring !== null ? tinggal.filter((p) => tingkat(p.total) === saring) : q3 ? penghuni : tinggal;
  const tersaring = dasar.filter((p) => `${p.nama} ${p.kamar}`.toLowerCase().includes(q3));

  const kepalaOrang = (p: PenghuniPelanggaran) => (
    <>
      <span className="pn-ava">{p.kamar}</span>
      <span className="pn-judul">
        {p.nama}
        <span>
          {p.total} poin · {p.catatan.length ? `${p.catatan.length} catatan` : 'belum ada catatan'}
          {p.masihTinggal ? '' : ' · sudah keluar'}{p.hangusBerikut ? ` · poin tertua hangus ${tgl(p.hangusBerikut)}` : ''}
        </span>
        {p.usulAkhiriSewa && <span style={{ color: 'var(--danger)' }}>Usulan pengakhiran sewa</span>}
      </span>
      <Meter dari={p.total} maks={maks} />
    </>
  );

  const riwayat = (
    <div className="pn-riwayat">
      <div className="card pn-sebaran">
        <div className="pn-atas"><b>Sebaran poin penghuni</b><span className="muted">{tinggal.length} orang tinggal</span></div>
        <div className="pn-batang" role="img" aria-label={TINGKAT.map((g, i) => `${jumlah[i]} orang ${g.sub.toLowerCase()}`).join(', ')}>
          {TINGKAT.map((g, i) => jumlah[i] > 0 && <i key={g.sub} className={`pn-g${i}`} data-redup={saring !== null && saring !== i} style={{ flex: jumlah[i] }} />)}
        </div>
      </div>
      <div className="pn-tingkatan" role="group" aria-label="Saring menurut poin">
        {TINGKAT.map(({ nama, sub, Ikon }, i) => (
          <button key={sub} type="button" className={`pn-g${i}`} aria-pressed={saring === i} onClick={() => setSaring((s) => (s === i ? null : i))}>
            <span className="pn-angka"><b>{jumlah[i]}</b><span className="pn-ikon"><Ikon size={20} aria-hidden /></span></span>
            <span>{nama}<small>{sub}</small></span>
          </button>
        ))}
      </div>
      {cariKotak('Cari penghuni atau nomor kamar', cariRiwayat, setCariRiwayat, 'Cari nama atau nomor kamar')}
      <p className="muted" role="status">
        {tersaring.length
          ? `${saring === null ? 'Semua penghuni' : `Penghuni ${TINGKAT[saring].sub.toLowerCase()}`} · ${tersaring.length} orang · urut nomor kamar`
          : 'Tidak ada yang cocok.'}
      </p>
      <div key={saring ?? 'semua'} className="pn-daftar">
        {tersaring.map((p, n) => {
          const gaya = { '--i': Math.min(n, 10) } as React.CSSProperties;
          const kelas = `card pn-lipat pn-orang pn-g${tingkat(p.total)}`;
          if (!p.catatan.length) {
            return (
              <section key={p.id} className={kelas} style={gaya}>
                <div className="pn-kepala pn-diam">{kepalaOrang(p)}</div>
              </section>
            );
          }
          return (
            <Lipat key={p.id} className={kelas} gaya={gaya} buka={orangBuka.has(p.id)} ubah={() => toggle(setOrangBuka, p.id)} kepala={kepalaOrang(p)}>
              <div className="pn-isi pn-kolom">
                {p.catatan.map((c) => (
                  <div key={c.id} className="pn-catatan">
                    <div className="pn-atas">
                      <span className="pn-kode">{c.kode || '-'}</span>
                      <div className="pn-teks">{c.nama}<small>{tgl(c.tanggal)}{c.status !== 'lama' ? ` · ${c.poin} poin` : ''}</small></div>
                      <span className={`pn-tag ${LABEL_STATUS[c.status]?.[1] ?? ''}`}>{LABEL_STATUS[c.status]?.[0] ?? c.status}</span>
                    </div>
                    {c.sanksi.some((s) => s.status !== 'belum_dilaksanakan') && (
                      <span className="pn-tags">
                        {c.sanksi.filter((s) => s.status !== 'belum_dilaksanakan').map((s) => (
                          <span key={s.id} className="pn-tag">{s.nama}{s.denda ? ` ${rp(s.denda)}` : ''} · {s.status}</span>
                        ))}
                      </span>
                    )}
                    {tahap(c).map((t) => <Aksi key={t} t={t} c={c} p={p} {...aksi} />)}
                    <Detail c={c} p={p} {...aksi} />
                  </div>
                ))}
              </div>
            </Lipat>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="pn">
      {toast}
      {banner}
      {!data.berlakuSejak && (
        <div className="banner warn" role="status">
          <CircleAlert size={16} />
          <span>Poin belum diberlakukan. Catatan tetap tersimpan, tetapi tidak memberi poin atau sanksi. Atur tanggalnya di Pengaturan &gt; Aturan Poin.</span>
        </div>
      )}
      <Tab label="Bagian menu pelanggaran" aktif={aktif} pilih={pindahTab}
        daftar={[{ id: 'tindak', teks: 'Ditindak', jumlah: perlu }, { id: 'catat', teks: 'Catat baru' }, { id: 'riwayat', teks: 'Riwayat' }]} />
      {aktif === 'catat' ? sukses || formCatat : aktif === 'tindak' ? tindak : riwayat}
    </div>
  );
}
