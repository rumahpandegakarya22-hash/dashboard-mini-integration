'use client';

import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle, Save, Trash2 } from 'lucide-react';
import type { Aturan, Parameter, TingkatLengkap } from '@/lib/poin/skema';

const API = '/api/ops/admin/aturan-poin';

interface Data { aturan: Aturan[]; tangga: TingkatLengkap[]; parameter: Parameter }
interface Isian {
  nama: string;
  label: string;
  jenis: 'teks' | 'panjang' | 'angka' | 'angka-kosong' | 'tanggal' | 'centang' | 'pilihan';
  pilihan?: string[];
  bantuan?: string;
  kunci?: boolean;
}

const ISIAN_ATURAN: Isian[] = [
  { nama: 'kode', label: 'Kode', jenis: 'teks', bantuan: 'Huruf besar + angka, mis. R7. Tidak bisa diubah setelah disimpan.', kunci: true },
  { nama: 'nama', label: 'Pelanggaran', jenis: 'teks' },
  { nama: 'kelompok', label: 'Kelompok', jenis: 'pilihan', pilihan: ['ringan', 'sedang', 'berat'] },
  { nama: 'poin', label: 'Poin', jenis: 'angka' },
  { nama: 'bukti', label: 'Bukti yang sah', jenis: 'teks' },
  { nama: 'dendaSatuan', label: 'Denda per satuan (Rp)', jenis: 'angka', bantuan: '0 = tidak ada. Ganti rugi manual: isi 1 dengan satuan "rupiah".' },
  { nama: 'satuan', label: 'Nama satuan', jenis: 'teks' },
  { nama: 'suratLangsung', label: 'Surat langsung (ambang tingkat)', jenis: 'angka-kosong', bantuan: 'Kosong = mengikuti total poin saja.' },
  { nama: 'batasUlang', label: 'Usulkan akhiri sewa pada kejadian ke-', jenis: 'angka-kosong', bantuan: 'Kosong = tidak ada.' },
  { nama: 'aktif', label: 'Aktif (tampil sebagai pilihan)', jenis: 'centang' }
];
const ISIAN_TINGKAT: Isian[] = [
  { nama: 'ambang', label: 'Ambang total poin', jenis: 'angka', kunci: true },
  { nama: 'nama', label: 'Nama sanksi', jenis: 'teks' },
  { nama: 'denda', label: 'Denda (Rp)', jenis: 'angka' },
  { nama: 'tindakan', label: 'Tindakan wajib', jenis: 'teks' },
  { nama: 'pesan', label: 'Teks pesan WhatsApp', jenis: 'panjang', bantuan: 'Penanda: {nama} {pelanggaran} {tanggal} {poin} {total} {sanksi} {denda}' },
  { nama: 'akhiriSewa', label: 'Tingkat ini mengusulkan pengakhiran sewa', jenis: 'centang' }
];
const ISIAN_UMUM: Isian[] = [
  { nama: 'berlakuSejak', label: 'Mulai berlaku', jenis: 'tanggal', bantuan: 'Kosong = belum diberlakukan. Beri masa sosialisasi 14 hari.' },
  { nama: 'masaHangusHari', label: 'Poin hangus setelah (hari)', jenis: 'angka' },
  { nama: 'hariBersih', label: 'Pengurangan setiap sekian hari bersih', jenis: 'angka', bantuan: '0 = tanpa pengurangan.' },
  { nama: 'poinTurun', label: 'Poin dikurangi tiap kali', jenis: 'angka' },
  { nama: 'jendelaEskalasiHari', label: 'Mengulang dalam (hari) kena eskalasi', jenis: 'angka' },
  { nama: 'poinEskalasi', label: 'Tambahan poin eskalasi', jenis: 'angka' },
  { nama: 'jamPemberitahuan', label: 'Batas memberi tahu penghuni (jam)', jenis: 'angka' },
  { nama: 'jamKeberatan', label: 'Masa keberatan (jam)', jenis: 'angka' },
  { nama: 'jamKeputusan', label: 'Batas memutuskan keberatan (jam)', jenis: 'angka' },
  { nama: 'hariBayarDenda', label: 'Batas bayar denda (hari)', jenis: 'angka' }
];

const rp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

function bacaForm(form: HTMLFormElement, isian: Isian[]) {
  const f = new FormData(form);
  return Object.fromEntries(
    isian.map((i) => {
      const v = String(f.get(i.nama) ?? '').trim();
      if (i.jenis === 'centang') return [i.nama, f.has(i.nama)];
      // Angka kosong dikirim sebagai null; untuk isian wajib, server menolaknya dengan "harus angka".
      if (i.jenis === 'angka' || i.jenis === 'angka-kosong') return [i.nama, v === '' ? null : Number(v)];
      if (i.nama === 'satuan') return [i.nama, v || null];
      return [i.nama, v];
    })
  );
}

function Form({ id, isian, nilai, terkunci, baru, sibuk, onSimpan, children }: {
  id: string;
  isian: Isian[];
  nilai: Record<string, unknown>;
  terkunci: boolean;
  baru?: boolean;
  sibuk: boolean;
  onSimpan: (data: Record<string, unknown>, form: HTMLFormElement) => void;
  children?: React.ReactNode;
}) {
  return (
    <form
      className="form-col"
      onSubmit={(e) => {
        e.preventDefault();
        onSimpan(bacaForm(e.currentTarget, isian), e.currentTarget);
      }}
    >
      <fieldset disabled={terkunci || sibuk} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        {isian.map((i) => {
          const idIsian = `${id}-${i.nama}`;
          const awal = nilai[i.nama];
          const baca = !!i.kunci && !baru;
          return (
            <div className="field" key={i.nama}>
              {i.jenis === 'centang' ? (
                <label htmlFor={idIsian} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input id={idIsian} name={i.nama} type="checkbox" defaultChecked={!!awal} />
                  {i.label}
                </label>
              ) : (
                <>
                  <label htmlFor={idIsian}>{i.label}</label>
                  {i.jenis === 'pilihan' ? (
                    <select id={idIsian} name={i.nama} defaultValue={String(awal ?? i.pilihan![0])}>
                      {i.pilihan!.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  ) : i.jenis === 'panjang' ? (
                    <textarea id={idIsian} name={i.nama} rows={3} defaultValue={String(awal ?? '')} />
                  ) : (
                    <input
                      id={idIsian}
                      name={i.nama}
                      type={i.jenis === 'tanggal' ? 'date' : i.jenis === 'teks' ? 'text' : 'number'}
                      inputMode={i.jenis.startsWith('angka') ? 'numeric' : undefined}
                      defaultValue={String(awal ?? '')}
                      readOnly={baca}
                    />
                  )}
                </>
              )}
              {i.bantuan && <small className="muted">{i.bantuan}</small>}
            </div>
          );
        })}
      </fieldset>
      {!terkunci && (
        <div className="btn-row">
          <button type="submit" className="btn compact" disabled={sibuk}>
            {sibuk ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
            Simpan
          </button>
          {children}
        </div>
      )}
    </form>
  );
}

export default function AturanPoinPanel({ bisaUbah }: { bisaUbah: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);
  // Naik tiap kali data diterima, supaya isian form kembali mengikuti data tersimpan.
  const [versi, setVersi] = useState(0);

  async function panggil(method: 'GET' | 'PUT' | 'DELETE', body?: unknown, sukses?: string) {
    setSibuk(true);
    setPesan(null);
    try {
      const res = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memproses.');
      setData(json.data);
      setVersi((v) => v + 1);
      if (sukses) setPesan({ ok: true, teks: sukses });
      return true;
    } catch (e: unknown) {
      // Isian yang ditolak dibiarkan apa adanya supaya bisa diperbaiki.
      setPesan({ ok: false, teks: e instanceof Error ? e.message : 'Gagal memproses.' });
      return false;
    } finally {
      setSibuk(false);
    }
  }

  useEffect(() => {
    panggil('GET');
  }, []);

  const banner = pesan && (
    <div
      className={`banner ${pesan.ok ? 'info' : 'error'}`}
      role={pesan.ok ? 'status' : 'alert'}
      style={{ position: 'sticky', top: 8, zIndex: 5, marginBottom: 0, backdropFilter: 'blur(20px) brightness(0.35)' }}
    >
      {pesan.ok ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
      <span>{pesan.teks}</span>
    </div>
  );

  if (!data) {
    return banner || <div className="card"><div className="skeleton" style={{ height: 80 }} aria-busy="true" /></div>;
  }

  const simpan = (jenis: 'aturan' | 'tingkat' | 'parameter', isi: Record<string, unknown>, apa: string, baru = false) =>
    panggil('PUT', { jenis, data: isi, baru }, `${apa} tersimpan.`);

  const baris = (kunci: string, judul: React.ReactNode, isi: React.ReactNode) => (
    <details key={kunci} style={{ borderTop: '1px solid var(--border, #e5e5e5)' }}>
      <summary style={{ cursor: 'pointer', padding: '10px 0' }}>{judul}</summary>
      <div style={{ paddingBottom: 14 }}>{isi}</div>
    </details>
  );

  return (
    <div className="form-col" style={{ gap: 16 }}>
      {banner}
      <p className="muted">
        Perubahan hanya berlaku untuk catatan baru; catatan lama menyimpan angkanya sendiri.
        {!bisaUbah && ' Anda hanya bisa melihat; perubahan dilakukan Owner.'}
      </p>
      {!data.parameter.berlakuSejak && (
        <div className="banner info" role="status">
          <CircleAlert size={16} />
          <span>Poin belum diberlakukan. Isi tanggal &quot;Mulai berlaku&quot; di Angka Umum setelah peraturan disosialisasikan.</span>
        </div>
      )}

      <section className="card">
        <h2>Daftar Pelanggaran</h2>
        {data.aturan.map((a) =>
          baris(
            a.kode,
            <>
              <b>{a.kode}</b> · {a.nama} <span className="muted">({a.poin} poin{a.dendaSatuan > 1 ? `, ${rp(a.dendaSatuan)}/${a.satuan}` : ''}{a.aktif ? '' : ', nonaktif'})</span>
            </>,
            <Form key={`${a.kode}-${versi}`} id={`a-${a.kode}`} isian={ISIAN_ATURAN} nilai={{ ...a }} terkunci={!bisaUbah} sibuk={sibuk}
              onSimpan={(d) => simpan('aturan', d, `Aturan ${a.kode}`)} />
          )
        )}
        {bisaUbah &&
          baris(
            'baru',
            <b>+ Tambah pelanggaran</b>,
            <Form id="a-baru" isian={ISIAN_ATURAN} nilai={{ kelompok: 'ringan', poin: 1, dendaSatuan: 0, aktif: true }} terkunci={false} baru sibuk={sibuk}
              onSimpan={async (d, form) => { if (await simpan('aturan', d, `Aturan ${d.kode}`, true)) form.reset(); }} />
          )}
      </section>

      <section className="card">
        <h2>Tangga Sanksi</h2>
        {data.tangga.map((t) =>
          baris(
            `t${t.ambang}`,
            <>
              <b>{t.ambang} poin</b> · {t.nama} {t.denda > 0 && <span className="muted">(denda {rp(t.denda)})</span>}
            </>,
            <Form key={`${t.ambang}-${versi}`} id={`t-${t.ambang}`} isian={ISIAN_TINGKAT} nilai={{ ...t }} terkunci={!bisaUbah} sibuk={sibuk}
              onSimpan={(d) => simpan('tingkat', d, `Tingkat ${t.ambang}`)}>
              <button type="button" className="btn-plain danger" disabled={sibuk}
                onClick={() => { if (window.confirm(`Hapus tingkat ${t.ambang} poin?`)) panggil('DELETE', { ambang: t.ambang }, `Tingkat ${t.ambang} dihapus.`); }}>
                <Trash2 size={16} />
                Hapus tingkat
              </button>
            </Form>
          )
        )}
        {bisaUbah &&
          baris(
            't-baru',
            <b>+ Tambah tingkat</b>,
            <Form id="t-baru" isian={ISIAN_TINGKAT} nilai={{ denda: 0 }} terkunci={false} baru sibuk={sibuk}
              onSimpan={async (d, form) => { if (await simpan('tingkat', d, `Tingkat ${d.ambang}`, true)) form.reset(); }} />
          )}
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 16 }}>Angka Umum</h2>
        <Form key={`umum-${versi}`} id="umum" isian={ISIAN_UMUM} nilai={{ ...data.parameter }} terkunci={!bisaUbah} sibuk={sibuk}
          onSimpan={(d) => simpan('parameter', d, 'Angka umum')} />
      </section>
    </div>
  );
}
