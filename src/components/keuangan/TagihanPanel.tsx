'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { rupiah } from '@/lib/akuntansi/jenis';
import { dicicil } from '@/lib/akuntansi/cicilan';
import { fmtTanggal, hariIniIso } from '@/lib/format-tanggal';
import VerifikasiBuktiPanel from '../VerifikasiBuktiPanel';
import FormTagihan, { Bayar } from './FormTagihan';
import { minta } from './KeuanganPanel';

export interface DataTagihan {
  tagihan: { id: number; nomor: string; idPenghuni: string; nama: string; noKamar: string; jenis: string; periodeAkhir: string | null; total: number; dibayar: number; sisa: number; voidPada: string | null; keterangan: string; jatuhTempo: string; nominalCicilan: number; jadwal: { ke: number; nominal: number; jatuhTempo: string }[] }[];
  kwitansi: { transaksiId: string; tagihanId: number; nominal: number; tanggal: string; jenis: string; nomor: string | null }[];
  penghuni: { id: string; label: string; kamar: string; periodeBerikutnya: string | null }[];
  akunKas: { kode: number; nama: string }[];
  booking: { noBooking: string; nama: string; kamar: string; deposit: number }[];
  pengembalian: { id: number; nama: string; kamar: string; nominal: number }[];
  dpBebas: { noInv: string; nama: string; kamar: string; nominal: number }[];
}

export const kirimTagihan = <T,>(body: object) =>
  minta<T>('/api/ops/keuangan/tagihan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const status = (t: DataTagihan['tagihan'][number]) => (t.voidPada ? 'Dibatalkan' : t.sisa === 0 ? 'Lunas' : t.dibayar > 0 ? 'Cicilan' : 'Belum lunas');

export default function TagihanPanel({ bukti }: { bukti?: boolean }) {
  const [data, setData] = useState<DataTagihan | null>(null);
  const [galat, setGalat] = useState('');
  const [dibayar, setDibayar] = useState<number | null>(null);

  const muat = useCallback(async () => {
    try {
      setData(await minta<DataTagihan>('/api/ops/keuangan/tagihan'));
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat.');
    }
  }, []);
  useEffect(() => { void muat(); }, [muat]);

  async function batalkan(body: object) {
    const alasan = window.prompt('Alasan pembatalan?')?.trim();
    if (!alasan) return;
    setGalat('');
    try {
      await kirimTagihan({ ...body, alasan });
      await muat();
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal membatalkan.');
    }
  }

  if (!data) return galat ? <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div> : <p className="muted">Memuat…</p>;
  const pilihan = data.tagihan.find((t) => t.id === dibayar && t.sisa > 0 && !t.voidPada);

  return (
    <>
      <FormTagihan data={data} onTersimpan={muat} />
      {galat && <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>}
      {pilihan && <Bayar key={pilihan.id} tagihan={pilihan} data={data} tanggalAwal={hariIniIso()} onSelesai={async () => { setDibayar(null); await muat(); }} />}
      {bukti && <VerifikasiBuktiPanel onBerubah={muat} />}
      <section className="card">
        <h2 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: 12 }}>Tagihan</h2>
        <div className="table-scroll" role="region" aria-label="Daftar tagihan" tabIndex={0}>
          <table className="data-table">
            <thead><tr><th>Nomor</th><th>Penghuni</th><th>Sampai</th><th>Total</th><th>Sisa</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {data.tagihan.length === 0 && <tr><td colSpan={7} className="muted">Belum ada tagihan.</td></tr>}
              {data.tagihan.map((t) => (
                <tr key={t.id}>
                  <td>{t.nomor}{t.keterangan && <div className="muted">{t.keterangan}</div>}</td>
                  <td>{t.nama} ({t.noKamar})</td>
                  <td>{t.periodeAkhir ? fmtTanggal(t.periodeAkhir) : '—'}</td>
                  <td>{rupiah(t.total)}</td>
                  <td>{rupiah(t.voidPada ? 0 : t.sisa)}</td>
                  <td>
                    {status(t)}
                    {t.jatuhTempo && !t.voidPada && <div className="muted">Cicilan berikutnya {fmtTanggal(t.jatuhTempo)}{t.nominalCicilan > 0 && ` · ${rupiah(t.nominalCicilan)}`}</div>}
                    {data.kwitansi.filter((k) => k.tagihanId === t.id).map((k, _, semua) => (
                      <div key={k.transaksiId} className="muted">
                        {k.jenis === 'terima_tagihan' && dicicil(t.sisa, semua) && `Cicilan ${semua.filter((x) => x.jenis === 'terima_tagihan').indexOf(k) + 1} lunas · `}
                        {k.jenis === 'potong_dp' ? 'DP' : k.jenis === 'deposit_potong' ? 'Deposit' : `Kwitansi ${k.nomor}`} {rupiah(k.nominal)}, {fmtTanggal(k.tanggal)}{' '}
                        {k.jenis !== 'deposit_potong' && (
                          <button type="button" className="btn tabel secondary" onClick={() => void batalkan({ aksi: 'void_kwitansi', transaksiId: k.transaksiId })}>Batalkan bayar</button>
                        )}
                      </div>
                    ))}
                  </td>
                  <td>
                    {!t.voidPada && t.sisa > 0 && <button type="button" className="btn tabel" onClick={() => { setDibayar(t.id); window.scrollTo({ top: 0 }); }}>Bayar</button>}{' '}
                    {!t.voidPada && t.dibayar === 0 && <button type="button" className="btn tabel secondary" onClick={() => void batalkan({ aksi: 'void_tagihan', tagihanId: t.id })}>Batalkan tagihan</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
