'use client';

import { Fragment, useState } from 'react';
import { CircleAlert, LoaderCircle, Save } from 'lucide-react';
import { GlassDateField } from '@/components/ui/GlassCalendar';
import { rupiah } from '@/lib/akuntansi/jenis';
import { fmtTanggal, hariIniIso } from '@/lib/format-tanggal';
import IsianJadwal, { hitungRencana, type Rencana } from './IsianJadwal';
import Lampiran from './Lampiran';
import { kirimTagihan, type DataTagihan } from './TagihanPanel';

const angka = (s: string) => Number((s ?? '').replace(/\D/g, '') || 0);
const berpemisah = (n: number) => (n ? n.toLocaleString('id-ID') : '');

function useKirim(onSelesai: (hasil: unknown) => unknown) {
  const [sibuk, setSibuk] = useState(false);
  const [galat, setGalat] = useState('');
  const jalankan = async (kerja: () => Promise<unknown>) => {
    setSibuk(true); setGalat('');
    try {
      await onSelesai(await kerja());
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      setSibuk(false);
    }
  };
  return { sibuk, galat, jalankan };
}

const Galat = ({ teks }: { teks: string }) => (teks ? <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{teks}</span></div> : null);

function Isian({ id, label, value, onChange, uang, type }: { id: string; label: string; value: string; onChange: (v: string) => void; uang?: boolean; type?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type={type} inputMode={uang ? 'numeric' : undefined} autoComplete="off" value={value}
        onChange={(e) => onChange(uang ? berpemisah(angka(e.target.value)) : e.target.value)} />
    </div>
  );
}

function Pilih({ id, label, value, onChange, opsi }: { id: string; label: string; value: string; onChange: (v: string) => void; opsi: [string, string][] }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Pilih…</option>
        {opsi.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function Tanggal({ id, label, value, onChange, bolehDepan }: { id: string; label: string; value: string; onChange: (v: string) => void; bolehDepan?: boolean }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <GlassDateField id={id} value={value} onChange={(v) => onChange(!bolehDepan && v > hariIniIso() ? hariIniIso() : v)} buttonClassName="ou-datefield" />
    </div>
  );
}

const Simpan = ({ sibuk, mati, label = 'Simpan' }: { sibuk: boolean; mati: boolean; label?: string }) => (
  <button type="submit" className="btn" disabled={mati || sibuk} style={{ alignSelf: 'flex-start' }}>
    {sibuk ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />} {label}
  </button>
);

const opsiKas = (d: DataTagihan): [string, string][] => d.akunKas.map((a) => [String(a.kode), a.nama]);

export function Bayar({ tagihan, data, tanggalAwal, onSelesai }: { tagihan: DataTagihan['tagihan'][number]; data: DataTagihan; tanggalAwal: string; onSelesai: () => unknown }) {
  const [id] = useState(() => crypto.randomUUID());
  const [nominal, setNominal] = useState(() => berpemisah(tagihan.nominalCicilan || tagihan.sisa));
  const [kas, setKas] = useState('');
  const [tanggal, setTanggal] = useState(tanggalAwal);
  const [lampiranId, setLampiranId] = useState('');
  const { sibuk, galat, jalankan } = useKirim(onSelesai);
  const n = angka(nominal);
  const [rencana, setRencana] = useState<Rencana>({});
  // Jadwal disusun sekali, pada pembayaran sebagian yang pertama.
  const perluJadwal = n > 0 && n < tagihan.sisa && tagihan.jadwal.length === 0;
  const { jadwal, sah } = hitungRencana(rencana, tagihan.sisa, n, tanggal);
  const [ikut, setIkut] = useState<number[]>([]);
  const lain = data.tagihan.filter((t) => t.id !== tagihan.id && t.idPenghuni === tagihan.idPenghuni && t.sisa > 0 && !t.voidPada);
  const sekalian = lain.filter((t) => ikut.includes(t.id)).map((t) => ({ tagihanId: t.id, nominal: t.sisa }));
  const total = n + sekalian.reduce((j, x) => j + x.nominal, 0);

  return (
    <form className="card form-col" onSubmit={(e) => { e.preventDefault(); void jalankan(() => kirimTagihan({ aksi: 'bayar', id, tagihanId: tagihan.id, kas: Number(kas), nominal: n, tanggal, lampiranId, sekalian, jadwal: perluJadwal ? jadwal : undefined })); }}>
      <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>Bayar {tagihan.nomor} ({tagihan.nama})</h2>
      <Galat teks={galat} />
      {tagihan.jadwal.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18 }} aria-label="Jadwal cicilan">
          {tagihan.jadwal.map((j) => <li key={j.ke}>Cicilan {j.ke}: {rupiah(j.nominal)}, {fmtTanggal(j.jatuhTempo)}</li>)}
        </ul>
      )}
      <Isian id="byr-nominal" label="Nominal dibayar" uang value={nominal} onChange={setNominal} />
      {n > tagihan.sisa && <div className="banner error"><span>Melebihi sisa tagihan {rupiah(tagihan.sisa)}.</span></div>}
      {perluJadwal && <IsianJadwal idp="byr" isian={rencana} onUbah={setRencana} sisa={tagihan.sisa} pertama={n} tanggal={tanggal} />}
      {lain.length > 0 && (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>Satu transfer sekalian melunasi</legend>
          {lain.map((t) => (
            <label key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
              <input type="checkbox" style={{ width: 20, height: 20, minHeight: 0, flex: 'none' }} checked={ikut.includes(t.id)}
                onChange={(e) => setIkut((s) => (e.target.checked ? [...s, t.id] : s.filter((x) => x !== t.id)))} />
              {t.nomor} {t.keterangan} {rupiah(t.sisa)}
            </label>
          ))}
        </fieldset>
      )}
      <Pilih id="byr-kas" label="Masuk ke" value={kas} onChange={setKas} opsi={opsiKas(data)} />
      <Tanggal id="byr-tanggal" label="Tanggal bayar" value={tanggal} onChange={setTanggal} />
      <Lampiran id="byr-lampiran" jenis="pembayaran-sewa" value={lampiranId} onChange={setLampiranId} disabled={sibuk} />
      {n > 0 && n <= tagihan.sisa && <div className="banner info"><span>Terima {rupiah(total)}. Sisa {tagihan.nomor} sesudahnya {rupiah(tagihan.sisa - n)}.</span></div>}
      <Simpan sibuk={sibuk} mati={!n || n > tagihan.sisa || !kas || !lampiranId || (perluJadwal && !sah)} label="Simpan pembayaran" />
    </form>
  );
}

const KEJADIAN: [string, string][] = [
  ['sewa', 'Terbitkan sewa'], ['dp', 'Terima DP'], ['lain', 'Tagihan lain'], ['deposit_terima', 'Terima deposit'], ['deposit_kembali', 'Kembalikan deposit']
];

export default function FormTagihan({ data, onTersimpan }: { data: DataTagihan; onTersimpan: () => unknown }) {
  const [kejadian, setKejadian] = useState('');
  const [pesan, setPesan] = useState('');

  return (
    <section className="card form-col">
      {pesan && <div className="banner info" role="status"><span>{pesan}</span></div>}
      <Pilih id="tgh-kejadian" label="Yang dicatat" value={kejadian} onChange={(v) => { setKejadian(v); setPesan(''); }} opsi={KEJADIAN} />
      {kejadian && (
        <Isi key={kejadian} kejadian={kejadian} data={data}
          onSelesai={async (hasil) => {
            setPesan(['Tersimpan.', (hasil as { email?: string } | undefined)?.email].filter(Boolean).join(' '));
            setKejadian('');
            await onTersimpan();
          }} />
      )}
    </section>
  );
}

function Isi({ kejadian, data, onSelesai }: { kejadian: string; data: DataTagihan; onSelesai: (hasil: unknown) => unknown }) {
  const [f, setF] = useState<Record<string, string>>({ tanggal: hariIniIso() });
  const [lampiranId, setLampiranId] = useState('');
  const [hitungan, setHitungan] = useState<{ total: number; rincian: { label: string; value: string }[] } | null>(null);
  const [id] = useState(() => crypto.randomUUID());
  const { sibuk, galat, jalankan } = useKirim(onSelesai);
  const hitungKirim = useKirim(() => {});
  const v = (k: string) => f[k] ?? '';
  const isi = (k: string) => (x: string) => setF((s) => ({ ...s, [k]: x }));
  // Mengubah isian sewa membatalkan hitungan yang sudah tampil.
  const ubah = (k: string) => (x: string) => { isi(k)(x); setHitungan(null); };

  const penghuni = data.penghuni.find((p) => p.label === v('penghuni'));
  const dpKamar = data.dpBebas.filter((d) => d.kamar === penghuni?.kamar);
  const sewa = {
    penghuni: v('penghuni'), jumlahBulan: Number(v('jumlahBulan')), periodeAwal: v('periodeAwal'), tanggal: v('tanggal'),
    diskon: angka(v('diskon')), pajak: angka(v('pajak')), jumlahDenda: angka(v('jumlahDenda')), dendaPerUnit: angka(v('dendaPerUnit'))
  };
  const skema = v('skema');
  const terbit = kejadian === 'sewa' || kejadian === 'lain';
  // Yang harus dibayar penghuni: DP yang dipotong tidak ikut dicicil.
  const potonganDp = kejadian === 'sewa' ? dpKamar.find((d) => d.noInv === v('dpInvoice'))?.nominal ?? 0 : 0;
  const total = kejadian === 'sewa' ? Math.max((hitungan?.total ?? 0) - potonganDp, 0) : angka(v('nominal'));
  const diterima = skema === 'lunas' ? total : angka(v('bayar'));
  const [rencana, setRencana] = useState<Rencana>({});
  const { jadwal, sah: jadwalSah } = hitungRencana(rencana, total, diterima, v('tanggal'));
  // DP bisa sudah menutup seluruh tagihan; selain itu tagihan selalu dibuat bersama pembayarannya.
  const lunasDp = kejadian === 'sewa' && !!hitungan && total === 0;
  const langsung = terbit && !lunasDp && (skema === 'lunas' || skema === 'cicil');
  const bayarTerbit = () => (langsung ? { id, kas: Number(v('kas')), nominal: diterima, lampiranId, jadwal: skema === 'cicil' ? jadwal : undefined } : undefined);
  const skemaSiap = lunasDp || (langsung && !!v('kas') && !!lampiranId && diterima > 0 && (skema === 'lunas' || jadwalSah));
  const selisih = v('jenis') === 'selisih_kamar' ? { periodeAwal: v('berlaku') || hariIniIso(), jumlahBulan: Number(v('lama')) } : {};

  const kirim = () => {
    const uang = { kas: Number(v('kas')), lampiranId, tanggal: v('tanggal') };
    if (kejadian === 'sewa') return kirimTagihan({ aksi: 'sewa', ...sewa, dpInvoice: v('dpInvoice') || undefined, bayar: bayarTerbit() });
    if (kejadian === 'dp') return kirimTagihan({ aksi: 'dp', nama: v('nama'), noHp: v('noHp'), email: v('email'), noKamar: v('noKamar'), tglMasuk: v('tglMasuk'), ...uang });
    if (kejadian === 'lain') return kirimTagihan({ aksi: 'lain', id, idPenghuni: penghuni?.id, jenis: v('jenis'), nominal: angka(v('nominal')), keterangan: v('keterangan'), tanggal: v('tanggal'), ...selisih, bayar: bayarTerbit() });
    if (kejadian === 'deposit_terima') return kirimTagihan({ aksi: 'deposit_terima', noBooking: v('noBooking'), nominal: angka(v('nominal')), ...uang });
    return kirimTagihan({ aksi: 'deposit_kembali', kkId: Number(v('kkId')), ...uang });
  };

  const adaUang = !!v('kas') && !!lampiranId;
  const siap =
    kejadian === 'sewa' ? !!hitungan && skemaSiap
      : kejadian === 'dp' ? !!(v('nama') && v('noHp') && v('email') && v('noKamar') && v('tglMasuk')) && adaUang
        : kejadian === 'lain' ? !!(penghuni && v('jenis') && angka(v('nominal')) && (v('jenis') !== 'selisih_kamar' || v('lama')) && (v('jenis') !== 'tambahan' || v('keterangan').trim())) && skemaSiap
          : kejadian === 'deposit_terima' ? !!(v('noBooking') && angka(v('nominal'))) && adaUang
            : !!v('kkId') && adaUang;
  const pakaiKas = !terbit || langsung;

  const orang = (
    <Pilih id="tgh-penghuni" label="Penghuni" value={v('penghuni')}
      onChange={(x) => { setF((s) => ({ ...s, penghuni: x, periodeAwal: data.penghuni.find((p) => p.label === x)?.periodeBerikutnya ?? hariIniIso(), dpInvoice: '' })); setHitungan(null); }}
      opsi={data.penghuni.map((p) => [p.label, `${p.label} (kamar ${p.kamar})`])} />
  );

  return (
    <form className="form-col" onSubmit={(e) => { e.preventDefault(); void jalankan(kirim); }}>
      <Galat teks={galat || hitungKirim.galat} />
      {kejadian === 'sewa' && (
        <>
          {orang}
          <Pilih id="tgh-bulan" label="Lama sewa" value={v('jumlahBulan')} onChange={ubah('jumlahBulan')} opsi={[1, 2, 3, 6, 9, 12].map((n) => [String(n), `${n} bulan`])} />
          <Tanggal id="tgh-awal" label="Periode mulai" bolehDepan value={v('periodeAwal')} onChange={ubah('periodeAwal')} />
          <Isian id="tgh-diskon" label="Diskon" uang value={v('diskon')} onChange={ubah('diskon')} />
          <Isian id="tgh-pajak" label="Pajak" uang value={v('pajak')} onChange={ubah('pajak')} />
          <Isian id="tgh-denda" label="Denda per unit" uang value={v('dendaPerUnit')} onChange={ubah('dendaPerUnit')} />
          <Isian id="tgh-jumlahdenda" label="Jumlah unit denda" uang value={v('jumlahDenda')} onChange={ubah('jumlahDenda')} />
          {dpKamar.length > 0 && (
            <Pilih id="tgh-dp" label="Potong DP (pastikan milik penghuni ini)" value={v('dpInvoice')} onChange={ubah('dpInvoice')}
              opsi={dpKamar.map((d) => [d.noInv, `${d.noInv} ${d.nama} ${rupiah(d.nominal)}`])} />
          )}
        </>
      )}
      {kejadian === 'dp' && (
        <>
          <Isian id="tgh-nama" label="Nama calon penghuni" value={v('nama')} onChange={isi('nama')} />
          <Isian id="tgh-hp" label="Nomor WhatsApp" value={v('noHp')} onChange={isi('noHp')} />
          <Isian id="tgh-email" label="Email" type="email" value={v('email')} onChange={isi('email')} />
          <Isian id="tgh-kamar" label="Nomor kamar" value={v('noKamar')} onChange={isi('noKamar')} />
          <Tanggal id="tgh-masuk" label="Tanggal masuk" bolehDepan value={v('tglMasuk')} onChange={isi('tglMasuk')} />
          <p className="muted">DP 50% dari harga kamar.</p>
        </>
      )}
      {kejadian === 'lain' && (
        <>
          {orang}
          <Pilih id="tgh-jenis" label="Jenis tagihan" value={v('jenis')} onChange={isi('jenis')} opsi={[['listrik', 'Listrik tambahan'], ['selisih_kamar', 'Selisih pindah kamar'], ['tambahan', 'Tambahan lain']]} />
          <Isian id="tgh-nominal" label={v('jenis') === 'selisih_kamar' ? 'Total selisih' : 'Nominal'} uang value={v('nominal')} onChange={isi('nominal')} />
          {v('jenis') === 'selisih_kamar' && (
            <>
              <Tanggal id="tgh-berlaku" label="Berlaku mulai" bolehDepan value={v('berlaku') || hariIniIso()} onChange={isi('berlaku')} />
              <Pilih id="tgh-lama" label="Dibagi ke" value={v('lama')} onChange={isi('lama')} opsi={Array.from({ length: 12 }, (_, i) => [String(i + 1), `${i + 1} bulan`])} />
              {angka(v('nominal')) > 0 && v('lama') && <p className="muted">Sekitar {rupiah(Math.floor(angka(v('nominal')) / Number(v('lama'))))} per bulan.</p>}
            </>
          )}
          <Isian id="tgh-keterangan" label="Keterangan" value={v('keterangan')} onChange={isi('keterangan')} />
        </>
      )}
      {kejadian === 'deposit_terima' && (
        <>
          <Pilih id="tgh-booking" label="Booking" value={v('noBooking')} onChange={isi('noBooking')}
            opsi={data.booking.filter((b) => !b.deposit).map((b) => [b.noBooking, `Kamar ${b.kamar} ${b.nama}`])} />
          <Isian id="tgh-nominal" label="Nominal deposit" uang value={v('nominal')} onChange={isi('nominal')} />
        </>
      )}
      {kejadian === 'deposit_kembali' && (
        <Pilih id="tgh-kk" label="Check-out" value={v('kkId')} onChange={isi('kkId')}
          opsi={data.pengembalian.map((p) => [String(p.id), `Kamar ${p.kamar} ${p.nama} ${rupiah(p.nominal)}`])} />
      )}

      <Tanggal id="tgh-tanggal" label={kejadian === 'lain' || kejadian === 'sewa' ? 'Tanggal terbit' : 'Tanggal uang'} value={v('tanggal')} onChange={ubah('tanggal')} />

      {kejadian === 'sewa' && (
        <>
          <button type="button" className="btn secondary" style={{ alignSelf: 'flex-start' }}
            disabled={!penghuni || !sewa.jumlahBulan || !sewa.periodeAwal || hitungKirim.sibuk}
            onClick={() => void hitungKirim.jalankan(async () => setHitungan(await kirimTagihan({ aksi: 'hitung_sewa', ...sewa })))}>
            Hitung
          </button>
          {hitungan && (
            <>
              <dl className="card" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 16px', margin: 0 }}>
                {hitungan.rincian.map((r) => (
                  <Fragment key={r.label}><dt className="muted">{r.label}</dt><dd style={{ margin: 0, overflowWrap: 'anywhere' }}>{r.value}</dd></Fragment>
                ))}
              </dl>
            </>
          )}
        </>
      )}
      {lunasDp && <p className="muted">DP sudah menutup seluruh tagihan; tidak perlu pembayaran.</p>}
      {terbit && !lunasDp && (
        <>
          <Pilih id="tgh-skema" label="Pembayaran" value={skema} onChange={isi('skema')} opsi={[['lunas', 'Lunas'], ['cicil', 'Cicil']]} />
          {skema === 'cicil' && total === 0 && <p className="muted">{kejadian === 'sewa' ? 'Tekan Hitung dulu' : 'Isi nominal dulu'} untuk menyusun cicilan.</p>}
          {skema === 'cicil' && total > 0 && (
            <>
              <Isian id="tgh-bayar" label="Uang diterima (cicilan 1)" uang value={v('bayar')} onChange={isi('bayar')} />
              {diterima >= total && <div className="banner error"><span>Cicilan harus kurang dari {rupiah(total)}.</span></div>}
              {diterima > 0 && diterima < total && <IsianJadwal idp="tgh" isian={rencana} onUbah={setRencana} sisa={total} pertama={diterima} tanggal={v('tanggal')} />}
            </>
          )}
        </>
      )}
      {pakaiKas && (
        <>
          <Pilih id="tgh-kas" label={kejadian === 'deposit_kembali' ? 'Dibayar dari' : 'Masuk ke'} value={v('kas')} onChange={isi('kas')} opsi={opsiKas(data)} />
          <Lampiran id="tgh-lampiran" jenis={kejadian === 'dp' ? 'pembayaran-dp' : 'pembayaran-sewa'} value={lampiranId} onChange={setLampiranId} disabled={sibuk} />
        </>
      )}
      <Simpan sibuk={sibuk} mati={!siap} />
    </form>
  );
}
