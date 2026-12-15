'use client';

import { useCallback, useEffect, useState } from 'react';
import { minta } from './KeuanganPanel';

const LAPORAN = [
  ['LabaRugi', 'Laba Rugi'], ['Ekuitas', 'Perubahan Ekuitas'], ['Neraca', 'Neraca'], ['Cashflow', 'Arus Kas'], ['CALK', 'Catatan atas Laporan Keuangan']
] as const;
const URL_API = '/api/ops/keuangan/laporan';

export default function LaporanPanel({ periode }: { periode: string }) {
  const [data, setData] = useState<{ terkunci: boolean; kebijakan: string } | null>(null);
  const [teks, setTeks] = useState('');
  const [pesan, setPesan] = useState('');
  const [galat, setGalat] = useState('');
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    try {
      const d = await minta<{ terkunci: boolean; kebijakan: string }>(`${URL_API}?periode=${periode}`);
      setData(d); setTeks(d.kebijakan);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal memuat.');
    }
  }, [periode]);
  useEffect(() => { setPesan(''); setGalat(''); void muat(); }, [muat]);

  async function kirim(url: string, isi: object, berhasil: string) {
    setSibuk(true); setPesan(''); setGalat('');
    try {
      await minta(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) });
      setPesan(berhasil);
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Gagal.');
    } finally {
      setSibuk(false);
    }
  }

  return (
    <div className="form-col" style={{ gap: 20 }}>
      {galat && <div className="banner error" role="alert"><span>{galat}</span></div>}
      {pesan && <div className="banner info" role="status"><span>{pesan}</span></div>}
      {data && !data.terkunci && <p><strong>Sementara:</strong> bulan {periode} belum dikunci, angkanya masih bisa berubah.</p>}
      <ul className="form-col" style={{ listStyle: 'none', padding: 0 }}>
        {LAPORAN.map(([jenis, nama]) => (
          <li key={jenis} className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
            <span>{nama}</span>
            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <a className="btn tabel secondary" href={`/api/ops/admin/laporan-keuangan/pdf?periode=${periode}&jenis=${jenis}`} target="_blank" rel="noreferrer" aria-label={`Unduh PDF ${nama}`}>Unduh PDF</a>
              <button type="button" className="btn tabel secondary" disabled={sibuk} aria-label={`Arsipkan ${nama}`}
                onClick={() => { if (window.confirm(`Arsipkan ${nama} ${periode}? Berkas juga dikirim ke email penerima laporan.`)) void kirim('/api/ops/admin/laporan-keuangan', { periode, jenis }, `${nama} diarsipkan.`); }}>
                Arsipkan
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form className="card form-col" onSubmit={(e) => { e.preventDefault(); void kirim(URL_API, { kebijakan: teks }, 'Kebijakan akuntansi tersimpan.'); }}>
        <label className="field">
          <span>Kebijakan akuntansi (masuk ke CALK)</span>
          <textarea rows={5} maxLength={5000} value={teks} onChange={(e) => setTeks(e.target.value)} />
        </label>
        <button type="submit" className="btn" style={{ alignSelf: 'flex-start' }} disabled={sibuk || !teks.trim()}>Simpan</button>
      </form>
    </div>
  );
}
