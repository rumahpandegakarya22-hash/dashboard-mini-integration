'use client';

import { useEffect, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import type { Akun } from '@/lib/akuntansi/akun';
import type { bukuBesar, neracaSaldo, TransaksiBuku } from '@/lib/akuntansi/buku';
import { rupiah } from '@/lib/akuntansi/jenis';
import { fmtTanggal } from '@/lib/format-tanggal';
import { minta } from './KeuanganPanel';

type Lihat = 'jurnal' | 'besar' | 'neraca';
type Data =
  | { lihat: 'jurnal'; transaksi: TransaksiBuku[]; adaLagi: boolean }
  | ({ lihat: 'besar' } & Awaited<ReturnType<typeof bukuBesar>>)
  | ({ lihat: 'neraca' } & Awaited<ReturnType<typeof neracaSaldo>>);

const uang = (n: number) => (n ? rupiah(n) : '');

export default function BukuPanel({ akun, dari, sampai }: { akun: Akun[]; dari: string; sampai: string }) {
  const [lihat, setLihat] = useState<Lihat>('jurnal');
  const [kode, setKode] = useState('');
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState('');
  const [otomatis, setOtomatis] = useState(true);
  const [lagi, setLagi] = useState(false);

  useEffect(() => {
    let batal = false;
    setData(null); setGalat('');
    if (lihat === 'besar' && !kode) return;
    minta<object>(`/api/ops/keuangan/buku?lihat=${lihat}&dari=${dari}&sampai=${sampai}&akun=${kode}&otomatis=${otomatis ? 1 : 0}`)
      .then((r) => { if (!batal) setData({ ...r, lihat } as Data); })
      .catch((e: Error) => { if (!batal) setGalat(e.message); });
    return () => { batal = true; };
  }, [lihat, kode, dari, sampai, otomatis]);

  async function muatLagi() {
    if (data?.lihat !== 'jurnal' || lagi) return;
    setLagi(true); setGalat('');
    try {
      const r = await minta<{ transaksi: TransaksiBuku[]; adaLagi: boolean }>(`/api/ops/keuangan/buku?lihat=jurnal&dari=${dari}&sampai=${sampai}&otomatis=${otomatis ? 1 : 0}&mulai=${data.transaksi.length}`);
      setData({ lihat: 'jurnal', transaksi: [...data.transaksi, ...r.transaksi], adaLagi: r.adaLagi });
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat.');
    } finally {
      setLagi(false);
    }
  }

  return (
    <section className="card form-col">
      <div className="pl-tab" role="group" aria-label="Jenis buku" style={{ marginBottom: 16 }}>
        {([['jurnal', 'Jurnal umum'], ['besar', 'Buku besar'], ['neraca', 'Neraca saldo']] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={lihat === k} onClick={() => setLihat(k)}>{label}</button>
        ))}
      </div>

      {lihat === 'jurnal' && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <input type="checkbox" style={{ width: 20, height: 20, minHeight: 0, flex: 'none' }} checked={otomatis} onChange={(e) => setOtomatis(e.target.checked)} />
          Tampilkan jurnal otomatis (pengakuan pendapatan, penyusutan, pemakaian stok)
        </label>
      )}

      {lihat === 'besar' && (
        <div className="field">
          <label htmlFor="buku-akun">Akun</label>
          <select id="buku-akun" value={kode} onChange={(e) => setKode(e.target.value)}>
            <option value="">Pilih…</option>
            {akun.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
          </select>
        </div>
      )}

      {galat && <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>}
      {!data && !galat && (lihat !== 'besar' || kode) && <p className="muted">Memuat…</p>}

      {data && (
        <div className="table-scroll" role="region" aria-label="Isi buku" tabIndex={0}>
          <table className="data-table">
            {data.lihat === 'jurnal' && (
              <>
                <thead><tr><th>Tanggal</th><th>Akun</th><th>Debit</th><th>Kredit</th></tr></thead>
                <tbody>
                  {data.transaksi.length === 0 && <tr><td colSpan={4} className="muted">Belum ada jurnal.</td></tr>}
                  {data.transaksi.flatMap((t) => [
                    <tr key={t.id}><td>{fmtTanggal(t.tanggal)}</td><td colSpan={3}><strong>{t.keterangan}</strong></td></tr>,
                    ...t.baris.map((b) => (
                      <tr key={`${t.id}-${b.akun}`}><td /><td style={b.kredit ? { paddingLeft: 24 } : undefined}>{b.akun} {b.nama}</td><td>{uang(b.debit)}</td><td>{uang(b.kredit)}</td></tr>
                    ))
                  ])}
                </tbody>
              </>
            )}
            {data.lihat === 'besar' && (
              <>
                <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Debit</th><th>Kredit</th><th>Saldo</th></tr></thead>
                <tbody>
                  <tr><td /><td>Saldo awal bulan</td><td /><td /><td>{rupiah(data.saldoAwal)}</td></tr>
                  {data.baris.map((b) => (
                    <tr key={b.id}><td>{fmtTanggal(b.tanggal)}</td><td>{b.keterangan}</td><td>{uang(b.debit)}</td><td>{uang(b.kredit)}</td><td>{rupiah(b.saldo)}</td></tr>
                  ))}
                </tbody>
              </>
            )}
            {data.lihat === 'neraca' && (
              <>
                <thead><tr><th>Akun</th><th>Debit</th><th>Kredit</th></tr></thead>
                <tbody>
                  {data.baris.map((b) => <tr key={b.kode}><td>{b.kode} {b.nama}</td><td>{uang(b.debit)}</td><td>{uang(b.kredit)}</td></tr>)}
                  <tr><td><strong>Total</strong></td><td><strong>{rupiah(data.totalDebit)}</strong></td><td><strong>{rupiah(data.totalKredit)}</strong></td></tr>
                </tbody>
              </>
            )}
          </table>
        </div>
      )}
      {data?.lihat === 'jurnal' && data.adaLagi && (
        <button type="button" className="btn secondary" style={{ alignSelf: 'center' }} disabled={lagi} onClick={() => void muatLagi()}>
          {lagi ? 'Memuat…' : 'Muat 50 transaksi berikutnya'}
        </button>
      )}
    </section>
  );
}
