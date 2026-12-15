'use client';

import { useState } from 'react';
import { CircleAlert, Undo2 } from 'lucide-react';
import type { Akun } from '@/lib/akuntansi/akun';
import type { TransaksiBuku } from '@/lib/akuntansi/buku';
import { inputDariBaris, rupiah } from '@/lib/akuntansi/jenis';
import { fmtTanggal } from '@/lib/format-tanggal';
import type { IsiAwal } from './FormTransaksi';
import { minta } from './KeuanganPanel';

const tautan = (id: string) =>
  id.startsWith('http') || id.startsWith('/') ? id : id.startsWith('r2_') ? `/api/ops/berkas/${id}` : `https://drive.google.com/file/d/${id}/view`;

export default function DaftarTransaksi({ transaksi, akun, owner, onBatal }: {
  transaksi: TransaksiBuku[]; akun: Akun[]; owner: boolean; onBatal: (isi: IsiAwal | null) => unknown;
}) {
  const [galat, setGalat] = useState('');
  const [sibuk, setSibuk] = useState('');
  const [tampil, setTampil] = useState(50);

  async function batalkan(t: TransaksiBuku, isi: Omit<IsiAwal, 'kunci'> | null) {
    const alasan = window.prompt('Alasan pembatalan?')?.trim();
    if (!alasan) return;
    setSibuk(t.id); setGalat('');
    try {
      await minta('/api/ops/keuangan/transaksi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aksi: 'batalkan', id: t.id, alasan })
      });
      await onBatal(isi && { ...isi, kunci: t.id });
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal membatalkan.');
    } finally {
      setSibuk('');
    }
  }

  /* Sumber dana = akun kas/bank di jurnal; bila tidak ada (utang, uang pribadi) pakai sisi kredit. */
  const sumber = (t: TransaksiBuku) => {
    const kas = t.baris.filter((b) => akun.some((a) => a.kode === b.akun && a.kasBank));
    return (kas.length ? kas : t.baris.filter((b) => b.kredit > 0)).map((b) => b.nama).join(' → ');
  };

  return (
    <section className="card">
      <h2 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: 12 }}>Daftar transaksi</h2>
      {galat && <div className="banner error" role="alert"><CircleAlert size={16} /> <span>{galat}</span></div>}
      <div className="table-scroll" role="region" aria-label="Daftar transaksi" tabIndex={0}>
        <table className="data-table">
          <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Nominal</th><th>Sumber dana</th><th>Lampiran</th><th>Aksi</th></tr></thead>
          <tbody>
            {transaksi.length === 0 && <tr><td colSpan={6} className="muted">Belum ada transaksi.</td></tr>}
            {[...transaksi].reverse().slice(0, tampil).map((t) => {
              const input = t.dibatalkan || t.membalikId || (t.jenis === 'saldo_awal' && !owner) ? null : inputDariBaris(t.jenis, t.baris.map((b) => ({ akun: b.akun, debit: b.debit, kredit: b.kredit })));
              return (
                <tr key={t.id}>
                  <td>{fmtTanggal(t.tanggal)}</td>
                  <td>{t.keterangan}{t.dibatalkan && <><br /><strong>Dibatalkan</strong></>}</td>
                  <td>{rupiah(t.baris.reduce((n, b) => n + b.debit, 0))}</td>
                  <td>{sumber(t)}</td>
                  <td>{t.lampiranId ? <a href={tautan(t.lampiranId)} target="_blank" rel="noreferrer">Lihat</a> : '—'}</td>
                  <td>
                    {['beli_aset', 'beban_dimuka', 'penyesuaian'].includes(t.jenis) && !t.dibatalkan && !t.membalikId && (
                      <button type="button" className="btn tabel secondary" disabled={!!sibuk} onClick={() => void batalkan(t, null)}>
                        <Undo2 size={14} /> Batalkan
                      </button>
                    )}
                    {input && (
                      <button type="button" className="btn tabel secondary" disabled={!!sibuk} onClick={() => void batalkan(t, { input, tanggal: t.tanggal, keterangan: t.keterangan, lampiranId: t.lampiranId })}>
                        <Undo2 size={14} /> Batalkan dan isi ulang
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {transaksi.length > tampil && (
        <button type="button" className="btn secondary" style={{ display: 'block', margin: '14px auto 0' }} onClick={() => setTampil((n) => n + 50)}>
          Tampilkan 50 berikutnya ({transaksi.length - tampil} lagi)
        </button>
      )}
    </section>
  );
}
