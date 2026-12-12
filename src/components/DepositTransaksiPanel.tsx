'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleAlert } from 'lucide-react';

interface Data {
  enabled: boolean;
  nominal: number;
  akunKas: { kode: number; nama: string }[];
  booking: { noBooking: string; nama: string; kamar: string; deposit: number }[];
  pengembalian: { id: number; nama: string; kamar: string; nominal: number }[];
  denda: { id: number; penghuni: string; nama: string; sisa: number }[];
}

const rp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

export default function DepositTransaksiPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [akun, setAkun] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/ops/admin/deposit');
    const json = await res.json();
    if (!res.ok) return setError(json.error || 'Gagal memuat.');
    setData(json);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function kirim(body: Record<string, unknown>, tanya: string) {
    setError('');
    if (!akun && body.aksi !== 'batal') return setError('Pilih akun kas/bank dulu.');
    if (!window.confirm(tanya)) return;
    setBusy(true);
    const res = await fetch('/api/ops/admin/deposit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ akunKas: Number(akun), ...body }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setError(json.error || 'Gagal menyimpan.');
    await load();
    setBusy(false);
  }

  if (!data) return error ? <div className="banner error" role="alert">{error}</div> : null;

  if (!data.enabled && !data.pengembalian.length && !data.denda.length) return null;

  const baris = (judul: string, kunci: string | number, teks: string, tombol: React.ReactNode) => (
    <div key={kunci} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center' }}>
      <span><b>{judul}</b><br /><span className="muted" style={{ fontSize: '0.8125rem' }}>{teks}</span></span>
      {tombol}
    </div>
  );
  const tombol = (label: string, onClick: () => void) => (
    <button type="button" className="btn secondary tabel" disabled={busy} onClick={onClick}>{label}</button>
  );

  return (
    <div className="form-col" style={{ maxWidth: 560 }}>
      {error && <div className="banner error" role="alert"><CircleAlert size={16} /><span>{error}</span></div>}

      <div className="field">
        <label htmlFor="dep-akun">Akun kas/bank untuk pencatatan</label>
        <select id="dep-akun" value={akun} onChange={(e) => setAkun(e.target.value)}>
          <option value="">Pilih akun</option>
          {data.akunKas.map((a) => <option key={a.kode} value={a.kode}>{a.nama}</option>)}
        </select>
      </div>

      {data.pengembalian.length > 0 && (
        <section className="card form-col">
          <h2>Deposit harus dikembalikan</h2>
          {data.pengembalian.map((p) => baris(`${p.nama} (kamar ${p.kamar})`, p.id, rp(p.nominal),
            tombol('Catat dikembalikan', () => kirim({ aksi: 'kembalikan', id: p.id }, `Catat pengembalian ${rp(p.nominal)} ke ${p.nama}?`))))}
        </section>
      )}

      {data.denda.length > 0 && (
        <section className="card form-col">
          <h2>Denda belum dibayar</h2>
          {data.denda.map((d) => baris(d.penghuni, d.id, `${d.nama}: ${rp(d.sisa)}`,
            tombol('Catat bayar', () => kirim({ aksi: 'bayar-denda', id: d.id }, `Catat pembayaran denda ${rp(d.sisa)} dari ${d.penghuni}?`))))}
        </section>
      )}

      {data.enabled && (
        <section className="card form-col">
          <h2>Deposit penghuni</h2>
          {data.nominal <= 0 && <p className="muted">Isi Nominal Deposit di atas dulu.</p>}
          {data.booking.map((b) => baris(`${b.nama} (kamar ${b.kamar})`, b.noBooking, b.deposit > 0 ? `Tercatat ${rp(b.deposit)}` : 'Belum ada deposit',
            b.deposit > 0
              ? tombol('Batalkan', () => {
                  const alasan = window.prompt('Alasan membatalkan catatan deposit:');
                  if (alasan) kirim({ aksi: 'batal', noBooking: b.noBooking, alasan }, `Batalkan deposit ${b.nama}? Jurnalnya akan dibalik.`);
                })
              : data.nominal > 0 && tombol('Terima', () => kirim({ aksi: 'terima', noBooking: b.noBooking, nominal: data.nominal }, `Terima deposit ${rp(data.nominal)} dari ${b.nama}?`))))}
        </section>
      )}
    </div>
  );
}
