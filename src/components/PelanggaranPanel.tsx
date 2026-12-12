'use client';

import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, Copy, LoaderCircle, MessageCircle, Paperclip, Plus } from 'lucide-react';
import { digits } from '@/lib/dashboard/format';
import type { CatatanTampil, DataPelanggaran, PenghuniPelanggaran } from '@/lib/poin/layanan';

const API = '/api/ops/admin/pelanggaran';
const rp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
const hariIniWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

const isianKosong = () => ({
  idPenghuni: '', kode: '', tanggal: hariIniWib(), jam: '', area: '', deskripsi: '', tindakan: '', buktiUrl: '', saksi: '', jumlahSatuan: '',
});
type Isian = ReturnType<typeof isianKosong>;
interface Pratinjau { dihitung: boolean; sebelum: number; sesudah: number; eskalasi: number; menunggu: number; sanksi: { nama: string; denda: number }[] }
type Tab = 'tindak' | 'catat' | 'riwayat';

const LABEL_STATUS: Record<string, string> = { dicatat: 'Belum berlaku', berlaku: 'Berlaku', dibatalkan: 'Dibatalkan', void: 'Void', lama: 'Catatan lama (tanpa poin)' };
const ALASAN = {
  keberatan: { label: 'Alasan keberatan penghuni', tombol: 'Simpan keberatan', sukses: 'Keberatan dicatat.' },
  void: { label: 'Alasan void (catatan tetap tersimpan, sanksi yang belum selesai dibatalkan)', tombol: 'Void catatan ini', sukses: 'Catatan di-void.' },
};

type Kirim = (body: Record<string, unknown>, sukses: string) => Promise<boolean>;

type Akun = { kode: number; nama: string };

function Catatan({ c, p, owner, sibuk, kirim, tampilNama, akunKas }: { akunKas: Akun[]; c: CatatanTampil; p: PenghuniPelanggaran; owner: boolean; sibuk: boolean; kirim: Kirim; tampilNama?: boolean }) {
  const [disalin, setDisalin] = useState(false);
  const [mintaAlasan, setMintaAlasan] = useState<keyof typeof ALASAN | null>(null);
  const [alasan, setAlasan] = useState('');
  const terbuka = c.status === 'dicatat';
  const nomor = digits(p.hp);
  const tombol = (label: string, aksi: () => void, kelas = 'btn-plain') => (
    <button type="button" className={kelas} disabled={sibuk} onClick={aksi}>{label}</button>
  );
  const bukaAlasan = (jenis: keyof typeof ALASAN) => {
    setAlasan('');
    setMintaAlasan(jenis);
  };
  const langkah = !terbuka ? null
    : c.keberatanPada ? 'Ada keberatan, menunggu keputusan Owner.'
    : c.diberitahuPada ? `Masa keberatan sampai ${c.batasKeberatan}.`
    : 'Penghuni belum diberi tahu. Kirim pesannya, lalu tekan "Tandai sudah diberitahu".';
  const idAlasan = `pl-alasan-${c.id}`;
  return (
    <li className="pl-catatan">
      <div className="pl-kepala">
        <div>
          {tampilNama && <div className="pl-nama">{p.nama} · kamar {p.kamar}</div>}
          <b>{c.kode ? `${c.kode} · ` : ''}{c.nama}</b>
          <span className="pl-meta">
            #{c.id} · {c.tanggal}{c.jam ? ` ${c.jam}` : ''}{c.area ? ` · ${c.area}` : ''}{c.status !== 'lama' ? ` · ${c.poin} poin` : ''}
          </span>
        </div>
        <span className="pl-status" data-status={c.status}>{LABEL_STATUS[c.status] ?? c.status}</span>
      </div>
      <p>{c.deskripsi}</p>
      <span className="pl-meta">
        Bukti:{' '}
        {c.buktiUrl ? <a href={c.buktiUrl} target="_blank" rel="noopener noreferrer">buka berkas</a> : null}
        {c.buktiUrl && c.saksi ? ' · ' : ''}{c.saksi ? `saksi: ${c.saksi}` : ''}{!c.buktiUrl && !c.saksi ? '-' : ''}
      </span>
      {c.keberatanAlasan && <p>Keberatan: {c.keberatanAlasan}</p>}
      {c.voidAlasan && <p>Alasan void: {c.voidAlasan}</p>}
      {langkah && <p className="pl-langkah">{langkah}</p>}
      {c.sanksi.map((s) => (
        <div key={s.id} className="pl-kotak">
          <span>
            Sanksi: <b>{s.nama}</b>{s.denda > 0 ? ` · denda ${rp(s.denda)}${s.jatuhTempo ? `, jatuh tempo ${s.jatuhTempo}` : ''}` : ''} · {s.status.replace(/_/g, ' ')}
          </span>
          {s.status === 'belum_dilaksanakan' && s.denda === 0 && <div className="pl-aksi">{tombol('Tandai selesai', () => kirim({ aksi: 'selesai', id: s.id }, 'Sanksi ditandai selesai.'))}</div>}
          {s.status === 'belum_dilaksanakan' && s.denda > 0 && (
            <div className="pl-aksi">
              <select aria-label={`Akun kas untuk denda ${s.nama}`} defaultValue="" disabled={sibuk} onChange={(e) => {
                const akun = Number(e.target.value);
                e.target.value = '';
                if (akun && window.confirm('Catat denda ini sudah dibayar?')) kirim({ aksi: 'bayar-denda', id: s.id, akunKas: akun }, 'Pembayaran denda dicatat.');
              }}>
                <option value="">Catat bayar ke…</option>
                {akunKas.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
              </select>
            </div>
          )}
          {s.perluDitinjau && (
            <div role="status" className="pl-tinjau">
              <span><b>Perlu ditinjau:</b> {s.perluDitinjau}</span>
              {owner && (
                <div className="pl-aksi">
                  {tombol('Pertahankan', () => kirim({ aksi: 'tinjau', jenis: 'sanksi', id: s.id, batalkan: false }, 'Sanksi dipertahankan.'))}
                  {tombol('Batalkan sanksi', () => { if (window.confirm(`Batalkan sanksi "${s.nama}"?`)) kirim({ aksi: 'tinjau', jenis: 'sanksi', id: s.id, batalkan: true }, 'Sanksi dibatalkan.'); }, 'btn-plain danger')}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {c.kurang.map((k) => {
        const putus = (buat: boolean) => kirim({ aksi: 'tinjau', jenis: 'kurang', id: c.id, sanksiJenis: k.jenis, ambang: k.ambang, buat }, buat ? 'Sanksi dibuat.' : 'Sanksi diabaikan.');
        const label = `${k.nama}${k.denda ? ` (denda ${rp(k.denda)})` : ''}`;
        return (
          <div key={`${k.jenis}-${k.ambang}`} role="status" className="pl-kotak pl-tinjau">
            <span><b>Perlu ditinjau:</b> menurut riwayat, catatan ini seharusnya memuat &quot;{label}&quot;. Belum dibuat.</span>
            {owner && (
              <div className="pl-aksi">
                {tombol('Buat sanksi', () => { if (window.confirm(`Buat "${label}"?`)) putus(true); })}
                {tombol('Abaikan', () => { if (window.confirm(`Abaikan "${label}"? Tidak akan ditanyakan lagi.`)) putus(false); })}
              </div>
            )}
          </div>
        );
      })}
      {mintaAlasan ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await kirim({ aksi: mintaAlasan, id: c.id, alasan }, ALASAN[mintaAlasan].sukses)) setMintaAlasan(null);
          }}
        >
          <label htmlFor={idAlasan}>{ALASAN[mintaAlasan].label}</label>
          <textarea id={idAlasan} rows={3} maxLength={500} required autoFocus value={alasan} onChange={(e) => setAlasan(e.target.value)} />
          <div className="pl-aksi">
            <button type="submit" className="btn compact" disabled={sibuk || !alasan.trim()}>{ALASAN[mintaAlasan].tombol}</button>
            <button type="button" className="btn-plain" onClick={() => setMintaAlasan(null)}>Batal</button>
          </div>
        </form>
      ) : (
        <div className="pl-aksi">
          {c.pesanWa && nomor && (
            <a className="btn compact secondary" href={`https://wa.me/${nomor}?text=${encodeURIComponent(c.pesanWa)}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={16} /> Kirim WA
            </a>
          )}
          {c.pesanWa && (
            <button type="button" className="btn-plain" onClick={() => navigator.clipboard.writeText(c.pesanWa!).then(() => setDisalin(true))}>
              <Copy size={16} /> {disalin ? 'Tersalin' : 'Salin pesan'}
            </button>
          )}
          {terbuka && !c.diberitahuPada && tombol('Tandai sudah diberitahu', () => { if (window.confirm('Pesan sudah dikirim ke penghuni? Masa keberatan mulai dihitung sekarang.')) kirim({ aksi: 'beritahu', id: c.id }, 'Ditandai sudah diberitahu.'); }, 'btn compact')}
          {terbuka && c.diberitahuPada && !c.keberatanPada && tombol('Catat keberatan', () => bukaAlasan('keberatan'))}
          {owner && terbuka && c.keberatanPada && tombol('Tetap berlaku', () => kirim({ aksi: 'putuskan', id: c.id, hasil: 'berlaku' }, 'Catatan diberlakukan.'), 'btn compact')}
          {owner && terbuka && c.keberatanPada && tombol('Terima keberatan', () => kirim({ aksi: 'putuskan', id: c.id, hasil: 'dibatalkan' }, 'Keberatan diterima.'))}
          {owner && c.status !== 'void' && c.status !== 'lama' && tombol('Void', () => bukaAlasan('void'), 'btn-plain danger')}
        </div>
      )}
    </li>
  );
}

export default function PelanggaranPanel({ owner }: { owner: boolean }) {
  const [data, setData] = useState<DataPelanggaran | null>(null);
  const [isi, setIsi] = useState<Isian>(isianKosong);
  const [pratinjau, setPratinjau] = useState<Pratinjau | { galat: string } | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [cari, setCari] = useState('');
  const [akunKas, setAkunKas] = useState<Akun[]>([]);
  const [sibuk, setSibuk] = useState(false);
  const [mengunggah, setMengunggah] = useState(false);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);
  // Satu ID per isian: klik ganda tidak membuat dua catatan.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [kunciBerkas, setKunciBerkas] = useState(0);

  async function minta(method: 'GET' | 'POST', body?: unknown) {
    const res = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Gagal memproses.');
    return json;
  }

  async function jalankan(kerja: () => Promise<void>) {
    setSibuk(true);
    setPesan(null);
    try {
      await kerja();
      return true;
    } catch (e: unknown) {
      setPesan({ ok: false, teks: e instanceof Error ? e.message : 'Gagal memproses.' });
      return false;
    } finally {
      setSibuk(false);
    }
  }

  const kirim: Kirim = (body, sukses) =>
    jalankan(async () => {
      const hasil = (await minta('POST', body)).data;
      if (hasil) setData(hasil);
      setPesan({ ok: true, teks: hasil ? sukses : `${sukses} Daftar gagal dimuat; muat ulang halaman.` });
    });

  useEffect(() => {
    jalankan(async () => {
      const json = await minta('GET');
      setData(json.data);
      setAkunKas(json.akunKas ?? []);
    });
  }, []);

  const ubah = (k: keyof Isian, v: string) => setIsi((s) => ({ ...s, [k]: v }));
  const dataKirim = () => ({ ...isi, jumlahSatuan: isi.jumlahSatuan === '' ? 0 : Number(isi.jumlahSatuan) });

  const aturan = data?.aturan.find((a) => a.kode === isi.kode);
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

  async function unggah(berkas: File) {
    setMengunggah(true);
    setPesan(null);
    try {
      const f = new FormData();
      f.set('file', berkas);
      f.set('kind', 'pelanggaran');
      const res = await fetch('/api/ops/upload', { method: 'POST', body: f });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengunggah.');
      ubah('buktiUrl', json.url);
    } catch (e: unknown) {
      setPesan({ ok: false, teks: e instanceof Error ? e.message : 'Gagal mengunggah.' });
    } finally {
      setMengunggah(false);
    }
  }

  const banner = pesan && (
    <div className={`banner pl-pesan ${pesan.ok ? 'info' : 'error'}`} role={pesan.ok ? 'status' : 'alert'}>
      {pesan.ok ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
      <span>{pesan.teks}</span>
    </div>
  );
  if (!data) return banner || <div className="card"><div className="skeleton" style={{ height: 80 }} aria-busy="true" /></div>;

  const semua = data.penghuni.flatMap((p) => p.catatan.map((c) => ({ p, c })));
  const antrean = semua.filter(({ c }) => c.status === 'dicatat' || c.kurang.length > 0 || c.sanksi.some((s) => s.perluDitinjau));
  const berCatatan = data.penghuni.filter((p) => p.catatan.length).sort((a, b) => b.total - a.total || a.nama.localeCompare(b.nama));
  const kunciCari = cari.trim().toLowerCase();
  const tersaring = berCatatan.filter((p) => `${p.nama} ${p.kamar}`.toLowerCase().includes(kunciCari));
  const aktif: Tab = tab ?? (antrean.length ? 'tindak' : 'catat');
  const daftarTab: [Tab, string][] = [['tindak', `Perlu Ditindak (${antrean.length})`], ['catat', 'Catat Baru'], ['riwayat', `Riwayat (${berCatatan.length})`]];

  const input = (k: keyof Isian, label: string, type = 'text', placeholder = '') => (
    <div className="field">
      <label htmlFor={`pl-${k}`}>{label}</label>
      <input id={`pl-${k}`} type={type} value={isi[k]} placeholder={placeholder} onChange={(e) => ubah(k, e.target.value)} />
    </div>
  );

  return (
    <div className="form-col pl-panel">
      {banner}
      {!data.berlakuSejak && (
        <div className="banner info" role="status">
          <CircleAlert size={16} />
          <span>Poin belum diberlakukan. Catatan tetap tersimpan, tetapi tidak memberi poin atau sanksi. Atur tanggalnya di Pengaturan &gt; Aturan Poin.</span>
        </div>
      )}

      <div className="pl-tab" role="group" aria-label="Bagian menu pelanggaran">
        {daftarTab.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={aktif === k} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {aktif === 'catat' && (
        <section className="card">
          <h2>Catat Pelanggaran</h2>
          <h3>1. Siapa dan apa</h3>
          <div className="field">
            <label htmlFor="pl-penghuni">Penghuni <span className="req">*</span></label>
            <select id="pl-penghuni" value={isi.idPenghuni} onChange={(e) => ubah('idPenghuni', e.target.value)}>
              <option value="">Pilih penghuni</option>
              {data.penghuni.filter((p) => p.masihTinggal).map((p) => <option key={p.id} value={p.id}>{p.nama} (kamar {p.kamar}) · {p.total} poin</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="pl-kode">Pelanggaran <span className="req">*</span></label>
            <select id="pl-kode" value={isi.kode} onChange={(e) => ubah('kode', e.target.value)}>
              <option value="">Pilih pelanggaran</option>
              {data.aturan.map((a) => <option key={a.kode} value={a.kode}>{a.kode} · {a.nama}{a.poin > 0 ? ` (${a.poin} poin)` : ''}</option>)}
            </select>
            {aturan?.bukti && <div className="help">Bukti yang sah: {aturan.bukti}</div>}
          </div>
          {aturan && perluJumlah && input('jumlahSatuan', aturan.satuan === 'rupiah' ? 'Nilai ganti rugi (Rp) *' : `Jumlah ${aturan.satuan} (${rp(aturan.dendaSatuan)} per ${aturan.satuan}) *`, 'number')}

          <h3>2. Kejadian</h3>
          {input('tanggal', 'Tanggal kejadian *', 'date')}
          {input('jam', 'Jam', 'time')}
          {input('area', 'Area', 'text', 'Contoh: Dapur lantai 1')}
          <div className="field">
            <label htmlFor="pl-deskripsi">Deskripsi <span className="req">*</span></label>
            <textarea id="pl-deskripsi" rows={3} value={isi.deskripsi} onChange={(e) => ubah('deskripsi', e.target.value)} />
          </div>
          {input('tindakan', 'Tindakan di tempat', 'text', 'Opsional')}

          <h3>3. Bukti</h3>
          <div className="field">
            <label className={`file-btn${isi.buktiUrl ? ' filled' : ''}`}>
              {mengunggah ? <LoaderCircle size={18} className="spin" /> : <Paperclip size={18} />}
              <span>{mengunggah ? 'Mengunggah…' : isi.buktiUrl ? 'Berkas terunggah. Ketuk untuk mengganti.' : 'Unggah foto (maks. 2 MB)'}</span>
              <input key={kunciBerkas} type="file" accept="image/jpeg,image/png" disabled={mengunggah} onChange={(e) => e.target.files?.[0] && unggah(e.target.files[0])} />
            </label>
            <div className="help">Wajib ada berkas bukti atau nama saksi.</div>
          </div>
          {input('saksi', 'Saksi', 'text', 'Nama saksi atau staff yang menemukan')}

          <div className="pl-dampak" role="status">
            {!siapDiperkirakan ? 'Dampak poin muncul setelah penghuni, pelanggaran, dan tanggal terisi.'
              : !pratinjau ? 'Menghitung dampak…'
              : 'galat' in pratinjau ? pratinjau.galat
              : (
                <>
                  {pratinjau.dihitung ? (
                    <>
                      <b>Bila berlaku: {pratinjau.sebelum} → {pratinjau.sesudah} poin{pratinjau.eskalasi ? ` (eskalasi +${pratinjau.eskalasi})` : ''}</b>
                      <div>Sanksi: {pratinjau.sanksi.map((s) => s.nama + (s.denda ? ` (${rp(s.denda)})` : '')).join(', ') || 'tidak ada sanksi baru'}.</div>
                    </>
                  ) : <b>Tidak memberi poin atau sanksi: tanggalnya sebelum poin diberlakukan.</b>}
                  {pratinjau.menunggu > 0 && <div>{pratinjau.menunggu} catatan lain milik penghuni ini belum berlaku dan belum ikut dihitung.</div>}
                </>
              )}
          </div>
          <button type="button" className="btn" disabled={sibuk || mengunggah} onClick={async () => {
            if (await kirim({ aksi: 'catat', requestId, data: dataKirim() }, 'Pelanggaran tercatat. Langkah berikutnya: beri tahu penghuni.')) {
              setIsi(isianKosong());
              setRequestId(crypto.randomUUID());
              setKunciBerkas((k) => k + 1);
              setTab('tindak');
            }
          }}>
            {sibuk ? <LoaderCircle size={18} className="spin" /> : <Plus size={18} />}
            Catat
          </button>
        </section>
      )}

      {aktif === 'tindak' && (
        <section>
          {!antrean.length && <p className="card muted">Tidak ada yang menunggu.</p>}
          <ul className="pl-daftar">
            {antrean.map(({ p, c }) => <Catatan key={c.id} c={c} p={p} owner={owner} sibuk={sibuk} kirim={kirim} akunKas={akunKas} tampilNama />)}
          </ul>
        </section>
      )}

      {aktif === 'riwayat' && (
        <section className="pl-riwayat">
          {berCatatan.length > 0 && (
            <input type="search" aria-label="Cari penghuni atau nomor kamar" placeholder="Cari nama atau nomor kamar" value={cari} onChange={(e) => setCari(e.target.value)} />
          )}
          {!tersaring.length && <p className="card muted">{berCatatan.length ? 'Tidak ada yang cocok.' : 'Belum ada catatan.'}</p>}
          {tersaring.map((p) => (
            <details key={p.id} className="pl-orang">
              <summary>
                <span>
                  <b>{p.nama}</b>
                  <span className="pl-meta">kamar {p.kamar}{p.masihTinggal ? '' : ' (sudah keluar)'}{p.hangusBerikut ? ` · poin tertua hangus ${p.hangusBerikut}` : ''}</span>
                  {p.usulAkhiriSewa && <span className="pl-meta req">Usulan pengakhiran sewa</span>}
                </span>
                <span className="pl-status">{p.total} poin aktif</span>
              </summary>
              <ul className="pl-daftar">
                {p.catatan.map((c) => <Catatan key={c.id} c={c} p={p} owner={owner} sibuk={sibuk} kirim={kirim} akunKas={akunKas} />)}
              </ul>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
